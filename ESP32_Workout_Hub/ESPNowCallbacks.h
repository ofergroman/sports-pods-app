#ifndef ESP_NOW_CALLBACKS_H
#define ESP_NOW_CALLBACKS_H

#include <esp_now.h>
#include <BLEDevice.h>
#include "Constants.h"

// Forward declarations
extern BLECharacteristic* pCharacteristic;
extern bool deviceConnected;
extern uint8_t podCount;
extern PodInfo pods[];

// ESP-NOW callbacks
void OnDataSent(const uint8_t *mac_addr, esp_now_send_status_t status);

#if ESP_ARDUINO_VERSION_MAJOR >= 2
void OnDataRecv(const esp_now_recv_info_t *recv_info, const uint8_t *data, int len);
#else
void OnDataRecv(const uint8_t *mac, const uint8_t *data, int len);
#endif

#endif // ESP_NOW_CALLBACKS_H 