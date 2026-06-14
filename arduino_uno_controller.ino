/*
  Arduino Uno Controller Firmware - Smart Watering System
  --------------------------------------------------------
  ทำหน้าที่รับคำสั่งเกณฑ์ความชื้นจาก ESP32, อ่านค่าความชื้นจากดินทางขา A0,
  สั่งเปิด/ปิดปั๊มน้ำรีเลย์ทางขาดิจิตอล และส่งสัญญาณสถานะกลับไปยัง ESP32
  
  การต่อสายไฟของ Arduino Uno:
  - เซนเซอร์ความชื้นในดิน (Soil Moisture Sensor): ขา Signal ต่อกับ A0, VCC ต่อกับ 5V, GND ต่อกับ GND
  - รีเลย์คุมปั๊มน้ำ (Relay Module): ขา Control ต่อกับ Pin 3, VCC ต่อกับ 5V, GND ต่อกับ GND
  - ต่อกับ ESP32 (SoftwareSerial):
    - Pin 10 (RX) -> ต่อกับ TX2 (GPIO 17) ของ ESP32
    - Pin 11 (TX) -> ต่อกับ RX2 (GPIO 16) ของ ESP32
    - GND         -> ต่อกับ GND ของ ESP32
*/

#include <SoftwareSerial.h>

// กำหนดขาเซนเซอร์และปั๊มน้ำ
const int SOIL_SENSOR_PIN = A0;
const int PUMP_RELAY_PIN = 3;

// กำหนดขา SoftwareSerial เพื่อสื่อสารกับ ESP32 (RX=Pin 10, TX=Pin 11)
SoftwareSerial espSerial(10, 11);

// กำหนดขีดการวัดเซนเซอร์ความชื้น (แนะนำให้จุ่มน้ำและวัดแห้งเพื่อ Calibrate อีกครั้ง)
const int DRY_VALUE = 850;  // ค่าจาก Analog Read เมื่อเซนเซอร์แห้งสนิท
const int WET_VALUE = 350;  // ค่าจาก Analog Read เมื่อเซนเซอร์จุ่มน้ำเปียกสุดๆ

// ตัวแปรเก็บสถานะการทำงาน
int currentThreshold = 55;   // เกณฑ์เริ่มต้นในการรดน้ำ (เปอร์เซ็นต์)
bool isPumpActive = false;
bool manualOverride = false;
unsigned long lastMoistureReportTime = 0;
const unsigned long REPORT_INTERVAL = 2000; // ส่งรายงานความชื้นกลับทุก 2 วินาที

void setup() {
  // เริ่มต้น Hardware Serial สำหรับการตรวจสอบคอมพิวเตอร์ (Debug)
  Serial.begin(9600);
  Serial.println("[Arduino Uno] System starting...");

  // เริ่มต้น Software Serial สำหรับต่อกับ ESP32
  espSerial.begin(9600);
  Serial.println("[Arduino Uno] SoftwareSerial connected to ESP32 at 9600 bps");

  // ตั้งค่าขาควบคุมรีเลย์ปั๊มน้ำ
  pinMode(PUMP_RELAY_PIN, OUTPUT);
  digitalWrite(PUMP_RELAY_PIN, LOW); // ค่าเริ่มต้น: ปิดปั๊มน้ำ (LOW = ปิด, หากรีเลย์เป็น Active-LOW ให้ตั้งเป็น HIGH)
  Serial.println("[Arduino Uno] Pump Relay configured. Default: OFF");
}

void loop() {
  // 1. อ่านค่าความชื้นจากเซนเซอร์ A0
  int rawMoisture = analogRead(SOIL_SENSOR_PIN);
  
  // แปลงค่าจาก Analog (350-850) ให้เป็นเปอร์เซ็นต์ (0-100%)
  // ความชื้นชื้นมาก (ค่าดิบต่ำ) = 100%, แห้งมาก (ค่าดิบสูง) = 0%
  int moisturePercent = map(rawMoisture, DRY_VALUE, WET_VALUE, 0, 100);
  moisturePercent = constrain(moisturePercent, 0, 100); // บังคับไม่ให้เกิน 0-100%

  // 2. รับคำสั่งจาก ESP32 ผ่าน Software Serial
  if (espSerial.available() > 0) {
    String command = espSerial.readStringUntil('\n');
    command.trim();
    Serial.print("[Uno <- ESP32] Received: ");
    Serial.println(command);

    // ตรวจสอบคำสั่งต่างๆ
    if (command.startsWith("SET_LIMIT:")) {
      currentThreshold = command.substring(10).toInt();
      Serial.print("[Arduino Uno] Updated watering threshold to: ");
      Serial.print(currentThreshold);
      Serial.println("%");
    }
    else if (command == "PUMP_START") {
      manualOverride = true;
      turnPumpOn();
    }
    else if (command == "PUMP_STOP") {
      manualOverride = false;
      turnPumpOff();
    }
  }

  // 3. ควบคุมปั๊มน้ำอัตโนมัติตามความชื้น (หากไม่มีการสั่งแบบ Manual ค้างไว้)
  if (!manualOverride) {
    if (moisturePercent < currentThreshold && !isPumpActive) {
      // ความชื้นแห้งกว่าเกณฑ์ที่กำหนด -> เปิดปั๊มน้ำรดน้ำอัตโนมัติ
      Serial.print("[Arduino Uno] Moisture ");
      Serial.print(moisturePercent);
      Serial.print("% is below threshold ");
      Serial.print(currentThreshold);
      Serial.println("%. Starting pump...");
      
      turnPumpOn();
      espSerial.println("PUMP:ON"); // ส่งรายงานกลับไปยัง ESP32
    }
    else if (moisturePercent >= currentThreshold && isPumpActive) {
      // ความชื้นถึงเกณฑ์เป้าหมายเรียบร้อย -> ปิดปั๊มน้ำและรายงานเสร็จสิ้น
      Serial.print("[Arduino Uno] Soil hydrated to ");
      Serial.print(moisturePercent);
      Serial.print("% (>= target ");
      Serial.print(currentThreshold);
      Serial.println("%). Stopping pump...");
      
      turnPumpOff();
      espSerial.println("PUMP:OFF"); // ส่งรายงานหยุดกลับไปยัง ESP32 เพื่อแจ้งเตือนหน้าแอป
    }
  }

  // 4. ส่งข้อมูลความชื้นปัจจุบันให้ ESP32 สม่ำเสมอเพื่ออัปเดตบนหน้าแอป
  if (millis() - lastMoistureReportTime >= REPORT_INTERVAL) {
    lastMoistureReportTime = millis();
    
    // ส่งค่าความชื้น
    espSerial.print("MOISTURE:");
    espSerial.println(moisturePercent);
    
    // พิมพ์ค่าออกทางหน้าจอคอมพิวเตอร์เพื่อตรวจสอบ
    Serial.print("[Moisture Monitor] Raw: ");
    Serial.print(rawMoisture);
    Serial.print(" -> ");
    Serial.print(moisturePercent);
    Serial.print("%, Target: ");
    Serial.print(currentThreshold);
    Serial.print("%, Pump status: ");
    Serial.println(isPumpActive ? "ON" : "OFF");
  }
  
  delay(100); // พักการทำงานสั้นๆ ป้องกันการใช้ CPU ทำงานหนักเกินไป
}

// ฟังก์ชันเปิดปั๊มน้ำ
void turnPumpOn() {
  isPumpActive = true;
  digitalWrite(PUMP_RELAY_PIN, HIGH); // สั่งจ่ายไฟให้รีเลย์ (หากเป็นรีเลย์ Active-LOW ให้เปลี่ยนเป็น LOW)
  Serial.println("[Action] Pump is now ON");
}

// ฟังก์ชันปิดปั๊มน้ำ
void turnPumpOff() {
  isPumpActive = false;
  digitalWrite(PUMP_RELAY_PIN, LOW);  // สั่งตัดไฟรีเลย์ (หากเป็นรีเลย์ Active-LOW ให้เปลี่ยนเป็น HIGH)
  Serial.println("[Action] Pump is now OFF");
}
