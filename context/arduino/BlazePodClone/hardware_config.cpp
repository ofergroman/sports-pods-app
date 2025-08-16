#include "hardware_config.h"
#include "led_control.h"  // Include this to access COLOR_* constants
#include <ArduinoJson.h>  // Include this for StaticJsonDocument and serializeJson

// Initialize global variables
bool isSleeping = false;
bool isCharging = false;
unsigned long lastActivityTime = 0;
unsigned long lastBatteryCheck = 0;
uint8_t batteryLevel = 0;
float batteryVoltage = 0.0;

// BLE UUIDs for battery service
const char* BATTERY_SERVICE_UUID = "180F";  // Standard Battery Service UUID
const char* BATTERY_CHARACTERISTIC_UUID = "2A19";  // Standard Battery Level Characteristic UUID

void initializeI2C() {
    Wire.begin(SDA_PIN, SCL_PIN);
    Wire.setClock(400000); // Set I2C clock to 400kHz for faster data transfer
}

void initializeNeoPixel() {
    pixels.begin();
    pixels.setBrightness(50); // Set initial brightness to 50%
    pixels.show(); // Initialize all pixels to 'off'
}

void initializeAccelerometer() {
    if (!accel.begin()) {
        Serial.println("Could not find ADXL345 sensor");
        while (1);
    }
    
    accel.setRange(ADXL345_RANGE_16_G); // Set range to ±16g
    accel.setDataRate(ADXL345_DATARATE_100_HZ); // Set data rate to 100Hz
}

void configureAccelerometerForTap() {
    // Enable single and double tap detection
    accel.writeRegister(ADXL345_REG_TAP_AXES, 0x07);    // Enable tap detection on X, Y, Z axes
    accel.writeRegister(ADXL345_REG_THRESH_TAP, 0x30);   // Set tap threshold (62.5mg/LSB)
    accel.writeRegister(ADXL345_REG_DUR, 0x10);         // Set tap duration (625µs/LSB)
    accel.writeRegister(ADXL345_REG_LATENT, 0x00);      // Set tap latency (1.25ms/LSB)
    accel.writeRegister(ADXL345_REG_WINDOW, 0xFF);      // Set tap window (1.25ms/LSB)
    
    // Enable interrupts
    accel.writeRegister(ADXL345_REG_INT_ENABLE, 0x60);  // Enable single/double tap interrupts
}

void initializeBatteryMonitoring() {
    // Configure ADC
    adc_oneshot_unit_init_cfg_t init_config = {
        .unit_id = ADC_UNIT_1,
        .ulp_mode = ADC_ULP_MODE_DISABLE,
    };
    ESP_ERROR_CHECK(adc_oneshot_new_unit(&init_config, &adc1_handle));

    // Configure ADC channel with 11dB attenuation for 0-3.3V range
    adc_oneshot_chan_cfg_t config = {
        .atten = ADC_ATTEN_DB_11,
        .bitwidth = ADC_BITWIDTH_12,
    };
    ESP_ERROR_CHECK(adc_oneshot_config_channel(adc1_handle, ADC_CHANNEL_6, &config));

    // Configure charging status pin if available
    pinMode(CHARGING_PIN, INPUT);
    
    // Initial battery check
    checkBatteryStatus();
}

void checkBatteryStatus() {
    // Read battery voltage
    int adc_value;
    ESP_ERROR_CHECK(adc_oneshot_read(adc1_handle, ADC_CHANNEL_6, &adc_value));
    
    // Convert ADC value to voltage (using voltage divider)
    // ADC value (0-4095) -> Voltage (0-3.3V) -> Actual voltage (0-5V)
    batteryVoltage = (adc_value * ADC_REFERENCE_VOLTAGE / 4095.0) * BATTERY_VOLTAGE_DIVIDER;
    
    // Check charging status if pin is available
    isCharging = digitalRead(CHARGING_PIN);
    
    // Calculate battery level percentage
    if (batteryVoltage >= BATTERY_FULL_VOLTAGE) {
        batteryLevel = 100;
    } else if (batteryVoltage <= BATTERY_CRITICAL_VOLTAGE) {
        batteryLevel = 0;
    } else {
        batteryLevel = (batteryVoltage - BATTERY_CRITICAL_VOLTAGE) * 100 / (BATTERY_FULL_VOLTAGE - BATTERY_CRITICAL_VOLTAGE);
    }
    
    // Print debug information
    Serial.printf("Battery: %.2fV (%d%%) %s\n", 
                 batteryVoltage, 
                 batteryLevel,
                 isCharging ? "Charging" : "Not Charging");
    
    // Update LEDs to show battery status
    updateBatteryLEDs();
    
    // Send battery status via BLE if connected
    if (deviceConnected) {
        sendBatteryStatus();
    }
    
    lastBatteryCheck = millis();
}

void updateBatteryLEDs() {
    if (isCharging) {
        // Show charging animation (green pulsing)
        for (int i = 0; i < NUMPIXELS; i++) {
            pixels.setPixelColor(i, pixels.Color(0, 255, 0));
        }
        pixels.show();
    } else {
        // Show battery level using different colors
        uint32_t color;
        if (batteryLevel >= 50) {
            color = COLOR_GREEN;
        } else if (batteryLevel >= 20) {
            color = COLOR_YELLOW;
        } else {
            color = COLOR_RED;
        }
        
        // Light up LEDs based on battery level
        int numLit = (batteryLevel * NUMPIXELS) / 100;
        for (int i = 0; i < NUMPIXELS; i++) {
            pixels.setPixelColor(i, i < numLit ? color : COLOR_OFF);
        }
        pixels.show();
    }
}

void sendBatteryStatus() {
    if (deviceConnected && pBatteryCharacteristic) {
        StaticJsonDocument<100> doc;
        doc["type"] = "battery_status";
        doc["level"] = batteryLevel;
        doc["voltage"] = batteryVoltage;
        doc["charging"] = isCharging;
        
        String jsonString;
        serializeJson(doc, jsonString);
        pBatteryCharacteristic->setValue(jsonString.c_str());
        pBatteryCharacteristic->notify();
    }
}

void initializeBLE() {
    BLEDevice::init("SportHub01");
    pServer = BLEDevice::createServer();
    
    // Main service
    BLEService* pService = pServer->createService(SERVICE_UUID);
    pCharacteristic = pService->createCharacteristic(
        CHARACTERISTIC_UUID,
        BLECharacteristic::PROPERTY_READ |
        BLECharacteristic::PROPERTY_WRITE |
        BLECharacteristic::PROPERTY_NOTIFY |
        BLECharacteristic::PROPERTY_INDICATE
    );
    
    // Add the Client Characteristic Configuration Descriptor (CCCD)
    // This is REQUIRED for notifications to work reliably on iOS
    BLEDescriptor* pCCCD = new BLEDescriptor(BLEUUID((uint16_t)0x2902));
    uint8_t initialValue[2] = {0, 0};
    pCCCD->setValue(initialValue, 2);
    pCharacteristic->addDescriptor(pCCCD);
    
    // Add a User Description Descriptor for better device identification
    BLEDescriptor* pUserDescriptor = new BLEDescriptor(BLEUUID((uint16_t)0x2901));
    pUserDescriptor->setValue("BlazePodClone Communication");
    pCharacteristic->addDescriptor(pUserDescriptor);
    
    // We'll set callbacks in the setup() function in BlazePodClone.ino
    // No need to set callbacks here
    
    // Battery service
    BLEService* pBatteryService = pServer->createService(BATTERY_SERVICE_UUID);
    pBatteryCharacteristic = pBatteryService->createCharacteristic(
        BATTERY_CHARACTERISTIC_UUID,
        BLECharacteristic::PROPERTY_READ |
        BLECharacteristic::PROPERTY_NOTIFY
    );
    
    pCharacteristic->addDescriptor(new BLE2902());
    pBatteryCharacteristic->addDescriptor(new BLE2902());
    
    pService->start();
    pBatteryService->start();
    
    BLEAdvertising* pAdvertising = pServer->getAdvertising();
    pAdvertising->addServiceUUID(SERVICE_UUID);
    pAdvertising->addServiceUUID(BATTERY_SERVICE_UUID);
    pAdvertising->setScanResponse(true);
    pAdvertising->setMinPreferred(0x06);
    pAdvertising->setMaxPreferred(0x12);
    pAdvertising->start();
}

void enterSleepMode() {
    if (isSleeping) return;
    
    Serial.println("Entering sleep mode...");
    isSleeping = true;
    
    // Turn off LEDs
    setAllPixelsColor(COLOR_OFF);
    
    // Stop BLE advertising
    if (pServer) {
        pServer->getAdvertising()->stop();
    }
    
    // Configure wake-up sources
    esp_sleep_enable_timer_wakeup(SLEEP_TIMEOUT_MICROS);
    esp_sleep_enable_bt_wakeup();
    
    // Enter deep sleep
    esp_deep_sleep_start();
}

void wakeUp() {
    if (!isSleeping) return;
    
    Serial.println("Waking up...");
    isSleeping = false;
    
    // Restart BLE advertising
    if (pServer) {
        pServer->getAdvertising()->start();
    }
    
    // Update last activity time
    updateLastActivityTime();
    
    // Check battery status immediately after wake-up
    checkBatteryStatus();
}

void updateLastActivityTime() {
    lastActivityTime = millis();
}