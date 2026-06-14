/*
  ESP32 Gateway Firmware - Smart Watering System
  -----------------------------------------------
  ทำหน้าที่เป็น Gateway เชื่อมต่อ Wi-Fi และรับคำสั่งจาก Web Application Dashboard
  เพื่อส่งต่อไปยัง Arduino Uno ผ่านทาง Serial Communication (UART2)
  และคอยรายงานสถานะกลับไปยัง Dashboard
  
  การต่อสายไฟระหว่าง ESP32 และ Arduino Uno:
  - ESP32 TX2 (GPIO 17) -> Arduino RX (Pin 10 / SoftwareSerial RX)
  - ESP32 RX2 (GPIO 16) -> Arduino TX (Pin 11 / SoftwareSerial TX)
  - ESP32 GND          -> Arduino GND (สำคัญมาก: ต้องเชื่อมต่อสาย Ground ร่วมกัน)
*/

#include <WiFi.h>
#include <WebServer.h>

// กำหนดข้อมูล Wi-Fi
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// กำหนดพอร์ตของ Web Server
WebServer server(80);

// ใช้ Hardware Serial 2 ของ ESP32 (TX2=GPIO 17, RX2=GPIO 16)
#define RXD2 16
#define TXD2 17

// สถานะการจำลองข้อมูล
int currentThreshold = 50;
bool isPumpOn = false;
int currentMoisture = 0;

void setup() {
  // เริ่มต้น Serial สำหรับ Debugging
  Serial.begin(115200);
  delay(1000);
  Serial.println("\n[ESP32] starting...");

  // เริ่มต้น Serial 2 สำหรับสื่อสารกับ Arduino Uno (9600 bps)
  Serial2.begin(9600, SERIAL_8N1, RXD2, TXD2);
  Serial.println("[ESP32] Serial2 (UART to Uno) started at 9600 bps");

  // เชื่อมต่อ Wi-Fi
  WiFi.begin(ssid, password);
  Serial.print("[ESP32] Connecting to Wi-Fi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[ESP32] Wi-Fi Connected!");
    Serial.print("[ESP32] IP Address: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n[ESP32] Wi-Fi Connection Failed! Running in AP/Offline mode.");
    WiFi.softAP("Smart-Hydro-Gateway", "12345678");
    Serial.print("[ESP32] AP IP Address: ");
    Serial.println(WiFi.softAPIP());
  }

  // กำหนดเส้นทาง API (Endpoints) สำหรับ Web App
  server.on("/", HTTP_GET, handleRoot);
  server.on("/status", HTTP_GET, handleGetStatus);
  server.on("/set_threshold", HTTP_POST, handleSetThreshold);
  server.on("/manual_water", HTTP_POST, handleManualWater);
  
  // เปิดใช้งาน Web Server
  server.begin();
  Serial.println("[ESP32] HTTP Server started");
}

void loop() {
  // จัดการ Client Request
  server.handleClient();

  // อ่านข้อมูลสถานะที่ส่งกลับมาจาก Arduino Uno ผ่าน Serial2
  if (Serial2.available() > 0) {
    String incomingMsg = Serial2.readStringUntil('\n');
    incomingMsg.trim();
    Serial.print("[ESP32 <- Uno] Serial Rx: ");
    Serial.println(incomingMsg);

    // ประมวลผลข้อความจาก Arduino Uno
    // ตัวอย่างข้อความ: "PUMP:ON", "PUMP:OFF", "MOISTURE:45"
    if (incomingMsg.startsWith("PUMP:")) {
      String status = incomingMsg.substring(5);
      if (status == "ON") {
        isPumpOn = true;
        Serial.println("[ESP32] Alert: Arduino turned PUMP ON");
      } else if (status == "OFF") {
        isPumpOn = false;
        Serial.println("[ESP32] Alert: Arduino turned PUMP OFF. Watering completed!");
        sendLineNotification("การรดน้ำเสร็จสิ้นแล้ว! ความชื้นดินอยู่ในระดับปลอดภัย.");
      }
    } 
    else if (incomingMsg.startsWith("MOISTURE:")) {
      currentMoisture = incomingMsg.substring(9).toInt();
    }
  }
}

// หน้าเว็บควบคุมแบบย่อ (หรือใช้เป็นที่ส่งไฟล์ HTML/JSหลัก)
void handleRoot() {
  server.send(200, "text/plain", "ESP32 Water Controller API Gateway is running!");
}

// ส่งสถานะปัจจุบันกลับไปในรูปแบบ JSON
void handleGetStatus() {
  String json = "{";
  json += "\"status\":\"online\",";
  json += "\"pump\":" + String(isPumpOn ? "true" : "false") + ",";
  json += "\"threshold\":" + String(currentThreshold) + ",";
  json += "\"moisture\":" + String(currentMoisture);
  json += "}";
  
  server.sendHeader("Access-Control-Allow-Origin", "*"); // รองรับ CORS
  server.send(200, "application/json", json);
}

// รับค่าตั้งค่าความชื้นใหม่จาก Web App
void handleSetThreshold() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  if (server.hasArg("threshold")) {
    currentThreshold = server.arg("threshold").toInt();
    
    // ส่งข้อมูลต่อยอดไปยัง Arduino Uno ผ่าน Serial
    String serialCommand = "SET_LIMIT:" + String(currentThreshold) + "\n";
    Serial2.print(serialCommand);
    Serial.print("[ESP32 -> Uno] Forwarding command: ");
    Serial.print(serialCommand);

    server.send(200, "application/json", "{\"success\":true,\"msg\":\"Threshold updated to " + String(currentThreshold) + "\"}");
  } else {
    server.send(400, "application/json", "{\"success\":false,\"msg\":\"Missing threshold parameter\"}");
  }
}

// รับคำสั่งสั่งรดน้ำด้วยตนเอง (Manual Override)
void handleManualWater() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  if (server.hasArg("pump")) {
    String stateArg = server.arg("pump");
    String command = "";
    
    if (stateArg == "1" || stateArg == "true") {
      command = "PUMP_START\n";
      isPumpOn = true;
    } else {
      command = "PUMP_STOP\n";
      isPumpOn = false;
    }
    
    // ส่งต่อไปยัง Arduino Uno
    Serial2.print(command);
    Serial.print("[ESP32 -> Uno] Forwarding Manual Command: ");
    Serial.print(command);
    
    server.send(200, "application/json", "{\"success\":true}");
  } else {
    server.send(400, "application/json", "{\"success\":false}");
  }
}

// ฟังก์ชันเสริมสำหรับต่อยอดแจ้งเตือนผ่าน LINE Notify (หากต้องการใช้จริง ให้ใส่ Token)
void sendLineNotification(String message) {
  // ตัวอย่างโค้ดส่ง LINE Notify
  /*
  const char* lineToken = "YOUR_LINE_NOTIFY_TOKEN";
  if (WiFi.status() == WL_CONNECTED) {
    WiFiClientSecure client;
    client.setInsecure(); // ไม่ตรวจสอบ SSL Certificate เพื่อความเร็ว
    if (client.connect("notify-api.line.me", 443)) {
      String payload = "message=" + message;
      client.println("POST /api/notify HTTP/1.1");
      client.println("Host: notify-api.line.me");
      client.println("Authorization: Bearer " + String(lineToken));
      client.println("Content-Type: application/x-www-form-urlencoded");
      client.print("Content-Length: ");
      client.println(payload.length());
      client.println();
      client.print(payload);
      
      // อ่านคำตอบกลับ
      while (client.connected()) {
        String line = client.readStringUntil('\n');
        if (line == "\r") break;
      }
      Serial.println("[ESP32] LINE Notification sent.");
      client.stop();
    }
  }
  */
  Serial.println("[ESP32 -> System Log] LINE Notify Alert: " + message);
}
