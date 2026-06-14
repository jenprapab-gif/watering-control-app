// Initial Plant Database
const DEFAULT_PLANTS = [
    { id: '1', name: 'เสน่ห์จันทร์แดง (ต้องการน้ำมาก)', threshold: 75, currentMoisture: 50 },
    { id: '2', name: 'ลิ้นมังกร (ต้องการน้ำน้อย)', threshold: 35, currentMoisture: 42 },
    { id: '3', name: 'มอนสเตอร่า (ต้องการน้ำปานกลาง)', threshold: 55, currentMoisture: 52 }
];

// App State
let state = {
    plants: [...DEFAULT_PLANTS],
    activePlantId: '1',
    pumpStatus: false,
    manualOverride: false,
    hardwareConnected: true,
    mode: 'sim',          // 'sim' = Simulation, 'real' = Real hardware control
    esp32Ip: ''          // Real ESP32 IP address
};

// DOM Elements
const plantsContainer = document.getElementById('plants-container');
const addPlantForm = document.getElementById('add-plant-form');
const plantThresholdInput = document.getElementById('plant-threshold');
const thresholdValPreview = document.getElementById('threshold-val-preview');
const plantNameInput = document.getElementById('plant-name');
const plantCountBadge = document.getElementById('plant-count-badge');

const activePlantBadge = document.getElementById('active-plant-badge');
const currentMoistureVal = document.getElementById('current-moisture-val');
const targetMoistureVal = document.getElementById('target-moisture-val');
const pumpStatusVal = document.getElementById('pump-status-val');
const btnManualWater = document.getElementById('btn-manual-water');
const btnWaterText = document.getElementById('btn-water-text');
const pumpIconWrapper = document.getElementById('pump-icon-wrapper');
const gaugeFillCircle = document.getElementById('gauge-fill-circle');

const simMoistureSlider = document.getElementById('sim-moisture-slider');
const simMoistureLbl = document.getElementById('sim-moisture-lbl');
const toastContainer = document.getElementById('toast-container');
const simSensorInline = document.querySelector('.sim-sensor-inline');

const appModeSelect = document.getElementById('app-mode');
const esp32IpInput = document.getElementById('esp32-ip');

// Load Data from LocalStorage if available
function loadState() {
    const savedPlants = localStorage.getItem('watering_plants');
    if (savedPlants) {
        state.plants = JSON.parse(savedPlants);
    }
    const savedActiveId = localStorage.getItem('watering_active_id');
    if (savedActiveId && state.plants.some(p => p.id === savedActiveId)) {
        state.activePlantId = savedActiveId;
    }
    state.mode = localStorage.getItem('watering_mode') || 'sim';
    state.esp32Ip = localStorage.getItem('watering_esp32_ip') || '';
}

// Save Data to LocalStorage
function saveState() {
    localStorage.setItem('watering_plants', JSON.stringify(state.plants));
    localStorage.setItem('watering_active_id', state.activePlantId);
    localStorage.setItem('watering_mode', state.mode);
    localStorage.setItem('watering_esp32_ip', state.esp32Ip);
}

// Initialize Application
function init() {
    loadState();
    
    // Set UI dropdown/inputs from loaded state
    appModeSelect.value = state.mode;
    esp32IpInput.value = state.esp32Ip;
    
    renderPlantList();
    updateActivePlantUI();
    updateModeUI();
    setupEventListeners();
    
    // Start Loops
    setInterval(decayMoistureLoop, 3000);     // Simulation decay
    setInterval(hardwareControlLoop, 1000);  // Simulation control logic
    setInterval(pollEsp32Status, 2000);       // Polling physical ESP32 (only active in 'real' mode)
    setInterval(blinkConnectionIndicator, 5000); // Simulate connection pulse for dashboard
}

// Setup Listeners
function setupEventListeners() {
    // Mode selector change
    appModeSelect.addEventListener('change', (e) => {
        state.mode = e.target.value;
        saveState();
        updateModeUI();
    });

    // ESP32 IP input change
    esp32IpInput.addEventListener('input', (e) => {
        state.esp32Ip = e.target.value.trim();
        saveState();
    });

    // Threshold slider preview
    plantThresholdInput.addEventListener('input', (e) => {
        thresholdValPreview.textContent = `${e.target.value}%`;
    });

    // Add Plant Form Submit
    addPlantForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = plantNameInput.value.trim();
        const threshold = parseInt(plantThresholdInput.value, 10);
        
        if (name) {
            const newPlant = {
                id: Date.now().toString(),
                name: name,
                threshold: threshold,
                currentMoisture: Math.floor(Math.random() * 30) + 30
            };
            state.plants.push(newPlant);
            saveState();
            renderPlantList();
            
            showToast(`เพิ่มต้นไม้ "${name}" สำเร็จแล้ว!`, 'success');
            addLog(`[App] เพิ่มต้นไม้ใหม่: ${name} (เป้าหมาย ${threshold}%)`, 'info');
            
            selectPlant(newPlant.id);
            
            // Reset Form
            plantNameInput.value = '';
            plantThresholdInput.value = 50;
            thresholdValPreview.textContent = '50%';
        }
    });

    // Manual Water Toggle Button
    btnManualWater.addEventListener('click', () => {
        toggleManualWatering();
    });

    // Hardware Simulator Moisture Slider
    simMoistureSlider.addEventListener('input', (e) => {
        const value = parseInt(e.target.value, 10);
        simMoistureLbl.textContent = `${value}%`;
        
        const activePlant = getActivePlant();
        if (activePlant) {
            activePlant.currentMoisture = value;
            updateActivePlantUI(false);
        }
    });
}

// Update Mode UI
function updateModeUI() {
    const connInd = document.getElementById('conn-indicator');
    const connState = document.getElementById('connection-state');

    if (state.mode === 'real') {
        esp32IpInput.style.display = 'inline-block';
        simSensorInline.style.display = 'none'; // hide simulation slider in real mode
        
        // Reset connection indicator until poll succeeds
        connInd.className = 'status-indicator offline';
        connState.textContent = 'Connecting...';
        
        addLog(`[App] เปิดโหมดเชื่อมต่อบอร์ดจริง (Real Board Mode) IP: ${state.esp32Ip}`, 'info');
        pollEsp32Status(); // trigger immediate status fetch
    } else {
        esp32IpInput.style.display = 'none';
        simSensorInline.style.display = 'flex'; // show slider in simulation
        
        connInd.className = 'status-indicator online';
        connState.textContent = 'ESP32 Simulator';
        
        addLog(`[App] เปิดโหมดจำลองภายในแอป (Simulation Mode)`, 'info');
        updateActivePlantUI(true);
    }
}

// Get Currently Selected Plant
function getActivePlant() {
    return state.plants.find(p => p.id === state.activePlantId) || state.plants[0];
}

// Render the Plant List Sidebar
function renderPlantList() {
    plantsContainer.innerHTML = '';
    state.plants.forEach(plant => {
        const isSelected = plant.id === state.activePlantId;
        const item = document.createElement('div');
        item.className = `plant-item ${isSelected ? 'active' : ''}`;
        item.innerHTML = `
            <div class="plant-name-group">
                <span class="p-name">${plant.name}</span>
                <span class="p-desc">ความชื้นปัจจุบัน: <span class="moist-val-${plant.id}">${Math.round(plant.currentMoisture)}</span>%</span>
            </div>
            <div class="plant-value-group">
                <span class="p-thresh">เป้าหมาย ${plant.threshold}%</span>
                ${DEFAULT_PLANTS.some(dp => dp.id === plant.id) ? '' : `
                    <button class="delete-plant-btn" data-id="${plant.id}">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                    </button>
                `}
            </div>
        `;
        
        item.addEventListener('click', (e) => {
            if (e.target.closest('.delete-plant-btn')) return;
            selectPlant(plant.id);
        });

        const deleteBtn = item.querySelector('.delete-plant-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                deletePlant(plant.id);
            });
        }

        plantsContainer.appendChild(item);
    });
    
    plantCountBadge.textContent = `${state.plants.length} ต้น`;
}

// Select Plant
function selectPlant(id) {
    state.activePlantId = id;
    saveState();
    renderPlantList();
    updateActivePlantUI(true);
    
    const activePlant = getActivePlant();
    addLog(`[App] เลือกควบคุม: ${activePlant.name} (เกณฑ์ความชื้น: ${activePlant.threshold}%)`, 'info');
    
    // Send updated target to ESP32 (if real mode is active)
    sendThresholdToEsp32(activePlant.threshold);
}

// Delete Plant
function deletePlant(id) {
    const plant = state.plants.find(p => p.id === id);
    if (!plant) return;
    
    state.plants = state.plants.filter(p => p.id !== id);
    if (state.activePlantId === id) {
        state.activePlantId = state.plants[0].id;
    }
    
    saveState();
    renderPlantList();
    updateActivePlantUI(true);
    
    showToast(`ลบ "${plant.name}" เรียบร้อยแล้ว`, 'info');
    addLog(`[App] ลบต้นไม้: ${plant.name}`, 'warn');
}

// Update the Dashboard gauges & values
function updateActivePlantUI(syncSlider = true) {
    const activePlant = getActivePlant();
    if (!activePlant) return;

    activePlantBadge.textContent = activePlant.name;
    
    const moisture = Math.round(activePlant.currentMoisture);
    currentMoistureVal.textContent = moisture;
    targetMoistureVal.textContent = `${activePlant.threshold}%`;

    // Update SVG Circular Gauge
    const radius = 50;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (moisture / 100) * circumference;
    gaugeFillCircle.style.strokeDashoffset = offset;

    // Change gauge color based on status
    if (moisture < activePlant.threshold - 10) {
        gaugeFillCircle.style.stroke = 'var(--color-danger)'; // dry
    } else if (moisture >= activePlant.threshold) {
        gaugeFillCircle.style.stroke = 'var(--color-success)'; // perfect
    } else {
        gaugeFillCircle.style.stroke = 'var(--color-accent)'; // normal
    }

    // Update Slider
    if (syncSlider) {
        simMoistureSlider.value = moisture;
        simMoistureLbl.textContent = `${moisture}%`;
    }

    // Update inside sidebar list as well
    const listMoistSpan = document.querySelector(`.moist-val-${activePlant.id}`);
    if (listMoistSpan) {
        listMoistSpan.textContent = moisture;
    }
}

// Toggle Manual Watering Override
async function toggleManualWatering() {
    const activePlant = getActivePlant();
    const nextState = !state.pumpStatus;

    if (state.mode === 'real') {
        if (!state.esp32Ip) {
            showToast('กรุณาระบุ IP ของ ESP32 ก่อนสั่งรดน้ำ', 'warning');
            return;
        }
        try {
            const formData = new FormData();
            formData.append('pump', nextState ? '1' : '0');
            
            showToast(nextState ? `กำลังเปิดรดน้ำ...` : `กำลังปิดรดน้ำ...`, 'info');
            const res = await fetch(`http://${state.esp32Ip}/manual_water`, {
                method: 'POST',
                body: formData,
                mode: 'cors'
            });
            
            if (res.ok) {
                state.pumpStatus = nextState;
                state.manualOverride = nextState;
                updatePumpUI();
                showToast(nextState ? `สั่งเปิดรดน้ำบอร์ดจริงสำเร็จ` : `สั่งหยุดรดน้ำบอร์ดจริงสำเร็จ`, 'success');
            } else {
                showToast('ส่งคำสั่งไปยังบอร์ดไม่สำเร็จ', 'danger');
            }
        } catch (err) {
            showToast('เชื่อมต่อกับบอร์ด ESP32 ล้มเหลว', 'danger');
            console.error(err);
        }
        return;
    }

    // Local Simulation Mode Code
    if (state.pumpStatus) {
        // Turning off
        state.pumpStatus = false;
        state.manualOverride = false;
        updatePumpUI();
        addLog(`[App -> Simulator] ร้องขอหยุดการรดน้ำ (Manual Stop)`, 'warn');
        showToast('หยุดรดน้ำต้นไม้เรียบร้อยแล้ว', 'info');
    } else {
        // Turning on
        state.pumpStatus = true;
        state.manualOverride = true;
        updatePumpUI();
        addLog(`[App -> Simulator] ร้องขอเปิดการรดน้ำสำหรับ "${activePlant.name}"`, 'success');
        showToast(`กำลังเริ่มรดน้ำ "${activePlant.name}"`, 'success');
    }
}

// Update Pump UI element classes
function updatePumpUI() {
    if (state.pumpStatus) {
        btnManualWater.classList.add('watering');
        btnWaterText.textContent = 'หยุดรดน้ำ (Manual)';
        pumpStatusVal.textContent = state.manualOverride ? 'เปิดทำงาน (Manual)' : 'เปิดทำงาน (Auto)';
        pumpIconWrapper.classList.add('active');
    } else {
        btnManualWater.classList.remove('watering');
        btnWaterText.textContent = 'สั่งรดน้ำทันที (Manual)';
        pumpStatusVal.textContent = 'ปิดทำงาน';
        pumpIconWrapper.classList.remove('active');
    }
}

// Send Target Threshold to ESP32 Board
async function sendThresholdToEsp32(threshold) {
    if (state.mode !== 'real' || !state.esp32Ip) return;
    try {
        const formData = new FormData();
        formData.append('threshold', threshold);
        
        const res = await fetch(`http://${state.esp32Ip}/set_threshold`, {
            method: 'POST',
            body: formData,
            mode: 'cors'
        });
        if (res.ok) {
            addLog(`[App -> ESP32] อัปเดตเป้าหมายความชื้นสำเร็จ: ${threshold}%`, 'success');
        }
    } catch (err) {
        console.error("Failed to send threshold:", err);
    }
}

// Poll real-time status from real ESP32 Board
async function pollEsp32Status() {
    if (state.mode !== 'real' || !state.esp32Ip) return;
    
    const connInd = document.getElementById('conn-indicator');
    const connState = document.getElementById('connection-state');
    
    try {
        // Fetch status with 2 seconds timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1800);
        
        const res = await fetch(`http://${state.esp32Ip}/status`, { 
            mode: 'cors',
            signal: controller.signal 
        });
        clearTimeout(timeoutId);
        
        const data = await res.json();
        
        if (!state.hardwareConnected) {
            showToast('เชื่อมต่อกับบอร์ด ESP32 สำเร็จ!', 'success');
            addLog('[App] เชื่อมต่อกับบอร์ด ESP32 เรียบร้อยแล้ว', 'success');
        }
        
        state.hardwareConnected = true;
        connInd.className = 'status-indicator online';
        connState.textContent = 'ESP32 Online';
        
        // Update states from real board
        const oldPumpStatus = state.pumpStatus;
        state.pumpStatus = data.pump;
        
        // If board changed pump state, update manual override flag
        if (oldPumpStatus !== state.pumpStatus) {
            state.manualOverride = false; // reset manual status to match auto control
            updatePumpUI();
            
            if (state.pumpStatus) {
                showToast('🚨 บอร์ดจริงเริ่มรดน้ำอัตโนมัติ!', 'warning');
            } else {
                showToast('🎉 บอร์ดจริงรดน้ำเสร็จสิ้นแล้ว!', 'success');
            }
        }
        
        const activePlant = getActivePlant();
        if (activePlant) {
            activePlant.currentMoisture = data.moisture;
            activePlant.threshold = data.threshold;
        }
        
        updateActivePlantUI(false); // Update gauges without resetting local slider
        
    } catch (err) {
        if (state.hardwareConnected) {
            showToast('การเชื่อมต่อกับบอร์ด ESP32 ขาดหาย', 'danger');
            addLog('[App] การเชื่อมต่อกับ ESP32 ขาดหาย กรุณาเช็คไอพีและสัญญาณบอร์ด', 'danger');
        }
        state.hardwareConnected = false;
        connInd.className = 'status-indicator offline';
        connState.textContent = 'ESP32 Offline';
    }
}

// Simulate environmental soil drying (Decay) (Simulation only)
function decayMoistureLoop() {
    if (state.mode !== 'sim') return;

    state.plants.forEach(plant => {
        if (state.pumpStatus && plant.id === state.activePlantId) {
            return;
        }
        const rate = (Math.random() * 0.6) + 0.2;
        plant.currentMoisture = Math.max(5, plant.currentMoisture - rate);
    });

    updateActivePlantUI(true);
    
    state.plants.forEach(plant => {
        const moistLabel = document.querySelector(`.moist-val-${plant.id}`);
        if (moistLabel) {
            moistLabel.textContent = Math.round(plant.currentMoisture);
        }
    });
}

// Real-time Hardware Controller Logic Simulation (Simulation only)
function hardwareControlLoop() {
    if (state.mode !== 'sim') return;

    const activePlant = getActivePlant();
    if (!activePlant) return;

    const currentMoist = activePlant.currentMoisture;
    const threshold = activePlant.threshold;

    // Automatic Control Logic
    if (!state.manualOverride) {
        if (currentMoist < threshold && !state.pumpStatus) {
            state.pumpStatus = true;
            updatePumpUI();
            
            addLog(`[Simulator] ความชื้นดินต่ำ (${Math.round(currentMoist)}% < เกณฑ์ ${threshold}%) -> สั่งปั๊มน้ำ ON`, 'danger');
            showToast(`🚨 ดินเริ่มแห้งแล้ว! เริ่มรดน้ำ "${activePlant.name}" อัตโนมัติ`, 'warning');

        } else if (currentMoist >= threshold && state.pumpStatus) {
            state.pumpStatus = false;
            updatePumpUI();

            addLog(`[Simulator] ความชื้นพอเหมาะ (${Math.round(currentMoist)}% >= เกณฑ์ ${threshold}%) -> สั่งปั๊มน้ำ OFF`, 'success');
            showToast(`🎉 รดน้ำสำเร็จ! ดินชื้นเพียงพอแล้วสำหรับ "${activePlant.name}" (${Math.round(currentMoist)}%)`, 'success');
        }
    }

    // Simulate watering increase
    if (state.pumpStatus) {
        const increaseRate = 3.5;
        activePlant.currentMoisture = Math.min(100, activePlant.currentMoisture + increaseRate);
        updateActivePlantUI(true);
    }
}

// Blink system connection dot to represent pulse (only for simulation aesthetics)
function blinkConnectionIndicator() {
    if (state.mode !== 'sim') return;
    
    const connInd = document.getElementById('conn-indicator');
    if (state.hardwareConnected) {
        connInd.style.opacity = 0.4;
        setTimeout(() => {
            connInd.style.opacity = 1;
        }, 150);
    }
}

// Helper: Add Logs to developer console
function addLog(text, type = 'info') {
    const time = new Date().toLocaleTimeString();
    console.log(`[${time}] [${type.toUpperCase()}] ${text}`);
}

// Helper: Show custom popup toast
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'warning') icon = '⚠️';
    if (type === 'danger') icon = '🚨';
    
    toast.innerHTML = `
        <span class="toast-icon">${icon}</span>
        <span class="toast-message">${message}</span>
    `;
    
    toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.add('show');
    }, 50);

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 4500);
}

// Launch application
window.onload = init;
