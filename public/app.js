const canvas = document.getElementById('simulationCanvas');
const ctx = canvas.getContext('2d');

const SLAG_SPECIFIC_HEAT_SOLID = 0.85;
const SLAG_SPECIFIC_HEAT_LIQUID = 1.2;
const SLAG_LATENT_HEAT = 270;
const SLAG_MELT_TEMP = 1350;
const SLAG_GLASS_TRANSITION_TEMP = 800;
const SLAG_DENSITY = 2800;
const SLAG_DIAMETER_AVG = 0.002;
const SLAG_DIAMETER_MIN = 0.0005;
const SLAG_DIAMETER_MAX = 0.005;
const AIR_SPECIFIC_HEAT = 1.005;
const AIR_DENSITY = 1.2;
const AIR_INLET_TEMP = 25;
const HEAT_TRANSFER_COEFF_BASE = 150;
const CRITICAL_COOLING_RATE = 100;

let isSimulating = false;
let animationId = null;
let simulationTime = 0;

let currentSlagTemp = 1500;
let initialSlagTemp = 1500;
let airVelocity = 5.0;
let currentAirTempOut = 25;
let glassContent = 0;
let recoveryEfficiency = 0;
let recoveredEnergy = 0;
let coolingRate = 0;
let crystalGrowthTime = 0;
let uniformityIndex = 100;

let sensibleHeatLiquid = 0;
let latentHeat = 0;
let sensibleHeatSolid = 0;
let totalAvailableHeat = 0;

let slagParticles = [];
let airParticles = [];
let particleDistribution = [];
let temperatureDistribution = [];
let timeSeriesData = [];

function getTemperatureColor(temp) {
    if (temp >= 1400) return '#ff4500';
    if (temp >= 1200) return '#ff6600';
    if (temp >= 1000) return '#ff8c00';
    if (temp >= 800) return '#ffa500';
    if (temp >= 600) return '#ffcc00';
    if (temp >= 400) return '#ffd700';
    if (temp >= 200) return '#9acd32';
    return '#4169e1';
}

function generateParticleDiameter() {
    const u = Math.random();
    return SLAG_DIAMETER_MIN + Math.pow(u, 0.7) * (SLAG_DIAMETER_MAX - SLAG_DIAMETER_MIN);
}

function calculateParticleRadius(diameter) {
    const minPixelSize = 2;
    const maxPixelSize = 10;
    const normalizedDiameter = (diameter - SLAG_DIAMETER_MIN) / (SLAG_DIAMETER_MAX - SLAG_DIAMETER_MIN);
    return minPixelSize + normalizedDiameter * (maxPixelSize - minPixelSize);
}

function initSlagParticles() {
    slagParticles = [];
    particleDistribution = [];
    const startX = 100;
    const startY = 80;
    
    for (let i = 0; i < 50; i++) {
        const diameter = generateParticleDiameter();
        const pixelRadius = calculateParticleRadius(diameter);
        
        const particle = {
            x: startX + Math.random() * 100 - 50,
            y: startY + Math.random() * 40,
            vx: 0.5 + Math.random() * 0.5,
            vy: 1 + Math.random() * 0.5,
            temp: initialSlagTemp + Math.random() * 50 - 25,
            diameter: diameter,
            radius: pixelRadius,
            mass: SLAG_DENSITY * (4 / 3) * Math.PI * Math.pow(diameter / 2, 3),
            surfaceArea: 4 * Math.PI * Math.pow(diameter / 2, 2),
            coolingRate: 0,
            glassContent: 95,
            opacity: 1,
            phase: 'falling'
        };
        
        slagParticles.push(particle);
        particleDistribution.push({
            diameter: diameter,
            coolingRate: 0,
            glassContent: 95
        });
    }
}

function initAirParticles() {
    airParticles = [];
    const startX = 750;
    const startY = 500;
    
    for (let i = 0; i < 30; i++) {
        airParticles.push({
            x: startX + Math.random() * 50,
            y: startY + Math.random() * 100 - 50,
            vx: -2 - airVelocity * 0.3 + Math.random() * 0.5,
            vy: -0.5 + Math.random(),
            temp: AIR_INLET_TEMP,
            radius: 2 + Math.random() * 2,
            opacity: 0.6
        });
    }
}

function calculateHeatTransferForParticle(particle, airVel, timeStep) {
    const h = HEAT_TRANSFER_COEFF_BASE * (1 + 0.3 * Math.sqrt(airVel));
    
    let cpEff;
    if (particle.temp > SLAG_MELT_TEMP) {
        cpEff = SLAG_SPECIFIC_HEAT_LIQUID;
    } else if (particle.temp >= SLAG_GLASS_TRANSITION_TEMP) {
        cpEff = SLAG_SPECIFIC_HEAT_LIQUID + SLAG_LATENT_HEAT / (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP);
    } else {
        cpEff = SLAG_SPECIFIC_HEAT_SOLID;
    }
    
    const airVolumeFlow = airVel * 0.1;
    const airMassFlow = AIR_DENSITY * airVolumeFlow;
    
    const deltaT = particle.temp - currentAirTempOut;
    if (deltaT <= 0) return { slagTemp: particle.temp, energyTransferred: 0 };
    
    const heatTransferRate = h * particle.surfaceArea * deltaT;
    const heatTransferred = heatTransferRate * timeStep;
    
    const slagTempDrop = heatTransferred / (particle.mass * cpEff * 1000);
    const newSlagTemp = Math.max(AIR_INLET_TEMP, particle.temp - slagTempDrop);
    
    const airTempRise = heatTransferred / (airMassFlow * AIR_SPECIFIC_HEAT * 1000);
    const newAirTempOut = Math.min(particle.temp, AIR_INLET_TEMP + airTempRise);
    
    const coolingRateVal = (particle.temp - newSlagTemp) / timeStep;
    
    return {
        slagTemp: newSlagTemp,
        airTempOut: newAirTempOut,
        energyTransferred: heatTransferred / 1000,
        coolingRate: coolingRateVal
    };
}

function calculateGlassContentFromCooling(coolingRateVal, crystalGrowthTimeVal = 0) {
    if (coolingRateVal >= CRITICAL_COOLING_RATE) {
        return 95;
    }
    
    const coolingRatio = coolingRateVal / CRITICAL_COOLING_RATE;
    const timeWindow = (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) / Math.max(1, coolingRateVal);
    
    const effectiveGrowthTime = timeWindow + crystalGrowthTimeVal;
    const crystalFraction = Math.min(0.95, 1 - Math.exp(-effectiveGrowthTime / 0.3 * (1 - coolingRatio)));
    
    const glassContentVal = (1 - crystalFraction) * 100;
    return Math.max(2, Math.min(95, glassContentVal));
}

function calculateUniformityIndex(values) {
    if (values.length < 2) return 100;
    
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);
    
    return Math.max(0, 100 - (stdDev / avg * 100));
}

function calculateDetailedHeatBalance(initialTemp, finalTemp) {
    const cpLiquid = SLAG_SPECIFIC_HEAT_LIQUID;
    const cpSolid = SLAG_SPECIFIC_HEAT_SOLID;
    const totalMass = slagParticles.reduce((sum, p) => sum + p.mass, 0);
    
    let sensibleHeatLiquidVal = 0;
    let latentHeatVal = 0;
    let sensibleHeatSolidVal = 0;
    
    if (initialTemp > SLAG_MELT_TEMP) {
        if (finalTemp > SLAG_MELT_TEMP) {
            sensibleHeatLiquidVal = totalMass * cpLiquid * (initialTemp - finalTemp);
        } else {
            sensibleHeatLiquidVal = totalMass * cpLiquid * (initialTemp - SLAG_MELT_TEMP);
            latentHeatVal = totalMass * SLAG_LATENT_HEAT;
            
            if (finalTemp > SLAG_GLASS_TRANSITION_TEMP) {
                sensibleHeatSolidVal = totalMass * cpLiquid * (SLAG_MELT_TEMP - finalTemp);
            } else {
                sensibleHeatSolidVal = totalMass * cpLiquid * (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) +
                                   totalMass * cpSolid * (SLAG_GLASS_TRANSITION_TEMP - finalTemp);
            }
        }
    } else if (initialTemp > SLAG_GLASS_TRANSITION_TEMP) {
        if (finalTemp > SLAG_GLASS_TRANSITION_TEMP) {
            sensibleHeatSolidVal = totalMass * cpLiquid * (initialTemp - finalTemp);
        } else {
            sensibleHeatSolidVal = totalMass * cpLiquid * (initialTemp - SLAG_GLASS_TRANSITION_TEMP) +
                               totalMass * cpSolid * (SLAG_GLASS_TRANSITION_TEMP - finalTemp);
        }
    } else {
        sensibleHeatSolidVal = totalMass * cpSolid * (initialTemp - finalTemp);
    }
    
    return {
        sensibleHeatLiquid: sensibleHeatLiquidVal,
        latentHeat: latentHeatVal,
        sensibleHeatSolid: sensibleHeatSolidVal,
        totalAvailableHeat: sensibleHeatLiquidVal + latentHeatVal + sensibleHeatSolidVal
    };
}

function updateSimulation() {
    if (!isSimulating) return;
    
    simulationTime += 0.05;
    
    const timeStep = 0.05;
    const prevSlagTemp = currentSlagTemp;
    
    let totalSlagTemp = 0;
    let totalGlassContent = 0;
    let totalCoolingRate = 0;
    let totalEnergy = 0;
    let activeParticles = 0;
    let maxAirTempOut = AIR_INLET_TEMP;
    let inCrystallizationRange = false;
    
    slagParticles.forEach((particle, index) => {
        if (particle.phase !== 'settled') {
            const result = calculateHeatTransferForParticle(particle, airVelocity, timeStep);
            particle.temp = result.slagTemp;
            particle.coolingRate = result.coolingRate;
            particle.glassContent = calculateGlassContentFromCooling(particle.coolingRate, crystalGrowthTime);
            
            if (particle.temp < SLAG_MELT_TEMP && particle.temp > SLAG_GLASS_TRANSITION_TEMP) {
                inCrystallizationRange = true;
            }
            
            particle.x += particle.vx;
            particle.y += particle.vy;
            particle.vy += 0.05;
            
            if (particle.y > 450) {
                particle.y = 450;
                particle.phase = 'settled';
                particle.vx = 0;
                particle.vy = 0;
            }
            
            if (particle.x > 600) {
                particle.phase = 'settled';
                particle.vx = 0;
            }
            
            totalSlagTemp += particle.temp;
            totalGlassContent += particle.glassContent;
            totalCoolingRate += particle.coolingRate;
            totalEnergy += result.energyTransferred;
            maxAirTempOut = Math.max(maxAirTempOut, result.airTempOut);
            activeParticles++;
            
            if (particleDistribution[index]) {
                particleDistribution[index].coolingRate = particle.coolingRate;
                particleDistribution[index].glassContent = particle.glassContent;
            }
        }
    });
    
    if (inCrystallizationRange) {
        crystalGrowthTime += timeStep;
    }
    
    if (activeParticles > 0) {
        currentSlagTemp = totalSlagTemp / activeParticles;
        glassContent = totalGlassContent / activeParticles;
        coolingRate = totalCoolingRate / activeParticles;
        uniformityIndex = calculateUniformityIndex(
            slagParticles.filter(p => p.phase !== 'settled').map(p => p.glassContent)
        );
    }
    
    currentAirTempOut = maxAirTempOut;
    recoveredEnergy += totalEnergy;
    
    const heatBalance = calculateDetailedHeatBalance(initialSlagTemp, currentSlagTemp);
    sensibleHeatLiquid = heatBalance.sensibleHeatLiquid;
    latentHeat = heatBalance.latentHeat;
    sensibleHeatSolid = heatBalance.sensibleHeatSolid;
    totalAvailableHeat = heatBalance.totalAvailableHeat;
    
    recoveryEfficiency = totalAvailableHeat > 0 ? Math.min(95, (recoveredEnergy / totalAvailableHeat) * 100) : 0;
    
    airParticles.forEach(particle => {
        particle.vx = -2 - airVelocity * 0.3 + Math.random() * 0.5;
        particle.x += particle.vx;
        particle.y += particle.vy + (Math.random() - 0.5) * 0.5;
        
        const progress = 1 - (particle.x - 50) / 700;
        particle.temp = AIR_INLET_TEMP + (currentAirTempOut - AIR_INLET_TEMP) * Math.max(0, Math.min(1, progress));
        
        if (particle.x < 50) {
            particle.x = 750 + Math.random() * 50;
            particle.y = 400 + Math.random() * 100;
            particle.temp = AIR_INLET_TEMP;
        }
    });
    
    updateTemperatureDistributionLive();
    updateDataDisplay();
}

function updateTemperatureDistributionLive() {
    const activeParticles = slagParticles.filter(p => p.phase !== 'settled');
    if (activeParticles.length === 0) return;
    
    const bins = [
        { min: 0, max: 400, count: 0, label: '< 400°C' },
        { min: 400, max: 800, count: 0, label: '400-800°C' },
        { min: 800, max: 1200, count: 0, label: '800-1200°C' },
        { min: 1200, max: 1400, count: 0, label: '1200-1400°C' },
        { min: 1400, max: 2000, count: 0, label: '> 1400°C' }
    ];
    
    activeParticles.forEach(p => {
        const bin = bins.find(b => p.temp >= b.min && p.temp < b.max);
        if (bin) bin.count++;
    });
    
    temperatureDistribution = bins.map(b => ({
        label: b.label,
        count: b.count,
        percentage: ((b.count / activeParticles.length) * 100).toFixed(1)
    }));
}

function drawChamber() {
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.strokeStyle = '#3a3a5e';
    ctx.lineWidth = 8;
    
    ctx.beginPath();
    ctx.moveTo(50, 100);
    ctx.lineTo(50, 500);
    ctx.lineTo(750, 500);
    ctx.lineTo(750, 100);
    ctx.quadraticCurveTo(400, 50, 50, 100);
    ctx.stroke();
    
    ctx.fillStyle = 'rgba(30, 30, 50, 0.8)';
    ctx.fill();
    
    ctx.fillStyle = '#4a4a6e';
    ctx.beginPath();
    ctx.moveTo(50, 100);
    ctx.lineTo(150, 50);
    ctx.lineTo(750, 50);
    ctx.lineTo(750, 100);
    ctx.quadraticCurveTo(400, 70, 50, 100);
    ctx.fill();
    
    ctx.fillStyle = '#5a3a2a';
    ctx.fillRect(54, 480, 692, 16);
    
    ctx.fillStyle = '#6a4a3a';
    for (let i = 0; i < 20; i++) {
        const x = 100 + i * 35;
        ctx.beginPath();
        ctx.arc(x, 475, 8, 0, Math.PI * 2);
        ctx.fill();
    }
    
    ctx.fillStyle = '#2a4a6a';
    ctx.fillRect(720, 420, 60, 80);
    ctx.fillStyle = '#4a7aaa';
    ctx.font = '12px Arial';
    ctx.fillText('进风口', 725, 470);
    
    ctx.fillStyle = '#2a6a4a';
    ctx.fillRect(10, 120, 40, 80);
    ctx.fillStyle = '#4aaa7a';
    ctx.fillText('出风口', 15, 170);
}

function drawSlagPouring() {
    if (!isSimulating) return;
    
    const gradient = ctx.createLinearGradient(100, 30, 100, 100);
    gradient.addColorStop(0, '#ff4500');
    gradient.addColorStop(0.5, '#ff6600');
    gradient.addColorStop(1, '#ff8c00');
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(80, 30);
    ctx.lineTo(120, 30);
    ctx.lineTo(110 + Math.sin(simulationTime * 10) * 5, 100);
    ctx.lineTo(90 + Math.sin(simulationTime * 10) * 5, 100);
    ctx.closePath();
    ctx.fill();
    
    ctx.shadowColor = '#ff6600';
    ctx.shadowBlur = 20;
    ctx.fill();
    ctx.shadowBlur = 0;
}

function drawSlagParticles() {
    slagParticles.forEach(particle => {
        const surfaceColor = getTemperatureColor(particle.temp);
        
        if (showRadialGradient && usePopulationBalance) {
            const coreTemp = particle.temp * 1.15;
            const coreColor = getTemperatureColor(Math.min(coreTemp, 1600));
            
            const gradient = ctx.createRadialGradient(
                particle.x, particle.y, 0,
                particle.x, particle.y, particle.radius
            );
            gradient.addColorStop(0, coreColor);
            gradient.addColorStop(0.4, getTemperatureColor(particle.temp * 1.08));
            gradient.addColorStop(0.7, surfaceColor);
            gradient.addColorStop(1, surfaceColor + '60');
            
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.shadowColor = surfaceColor;
            ctx.shadowBlur = 15;
            ctx.fill();
            ctx.shadowBlur = 0;
            
            if (particle.radius > 6) {
                ctx.beginPath();
                ctx.arc(particle.x, particle.y, particle.radius * 0.6, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        } else {
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
            
            const gradient = ctx.createRadialGradient(
                particle.x, particle.y, 0,
                particle.x, particle.y, particle.radius
            );
            gradient.addColorStop(0, '#ffffff');
            gradient.addColorStop(0.3, surfaceColor);
            gradient.addColorStop(1, surfaceColor + '80');
            
            ctx.fillStyle = gradient;
            ctx.shadowColor = surfaceColor;
            ctx.shadowBlur = 15;
            ctx.fill();
            ctx.shadowBlur = 0;
        }
    });
}

function drawAirParticles() {
    airParticles.forEach(particle => {
        const color = getTemperatureColor(particle.temp);
        
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        ctx.fillStyle = color + '60';
        ctx.fill();
        
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - 10, particle.y);
        ctx.strokeStyle = color + '40';
        ctx.lineWidth = 2;
        ctx.stroke();
    });
}

function drawInfoPanel() {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(550, 120, 180, 100);
    ctx.strokeStyle = '#4a4a6e';
    ctx.lineWidth = 2;
    ctx.strokeRect(550, 120, 180, 100);
    
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.fillText('粒化仓状态', 560, 145);
    
    ctx.font = '12px Arial';
    ctx.fillStyle = '#a0a0a0';
    ctx.fillText(`模拟时间: ${simulationTime.toFixed(1)}s`, 560, 168);
    ctx.fillText(`渣粒数量: ${slagParticles.length}`, 560, 188);
    ctx.fillText(`状态: ${isSimulating ? '运行中' : '已暂停'}`, 560, 208);
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    drawChamber();
    drawSlagPouring();
    drawAirParticles();
    drawSlagParticles();
    drawInfoPanel();
    
    if (isSimulating) {
        updateSimulation();
    }
    
    animationId = requestAnimationFrame(render);
}

function updateDataDisplay() {
    document.getElementById('slagTempDisplay').textContent = currentSlagTemp.toFixed(1);
    document.getElementById('airTempDisplay').textContent = currentAirTempOut.toFixed(1);
    document.getElementById('glassContentDisplay').textContent = glassContent.toFixed(1);
    document.getElementById('efficiencyDisplay').textContent = recoveryEfficiency.toFixed(1);
    document.getElementById('energyDisplay').textContent = recoveredEnergy.toFixed(2);
    document.getElementById('coolingRateDisplay').textContent = coolingRate.toFixed(1);
    document.getElementById('uniformityDisplay').textContent = uniformityIndex.toFixed(0);
    document.getElementById('crystalTimeDisplay').textContent = crystalGrowthTime.toFixed(2);
    
    document.getElementById('sensibleLiquidDisplay').textContent = sensibleHeatLiquid.toFixed(2) + ' kJ';
    document.getElementById('latentHeatDisplay').textContent = latentHeat.toFixed(2) + ' kJ';
    document.getElementById('sensibleSolidDisplay').textContent = sensibleHeatSolid.toFixed(2) + ' kJ';
    document.getElementById('totalHeatDisplay').textContent = totalAvailableHeat.toFixed(2) + ' kJ';
    
    updateTemperatureDistribution();
    updatePhaseAnimation();
}

function updateTemperatureDistribution() {
    const bars = document.querySelectorAll('#tempDistribution .temp-bar');
    if (!temperatureDistribution || temperatureDistribution.length !== bars.length) return;
    
    bars.forEach((bar, idx) => {
        const data = temperatureDistribution[idx];
        const fill = bar.querySelector('.bar-fill');
        const value = bar.querySelector('.bar-value');
        if (fill && value && data) {
            fill.style.width = data.percentage + '%';
            value.textContent = data.percentage + '%';
        }
    });
}

function updatePhaseAnimation() {
    const progressBar = document.getElementById('phaseProgress');
    const phaseStatus = document.getElementById('phaseStatus');
    const glassPercent = document.getElementById('phaseGlassPercent');
    const phaseDots = document.querySelectorAll('.phase-dot');
    
    if (!progressBar || !phaseStatus || !glassPercent) return;
    
    const glassValue = Math.min(100, Math.max(0, glassContent));
    progressBar.style.width = glassValue + '%';
    glassPercent.textContent = glassValue.toFixed(1) + '%';
    
    phaseDots.forEach(dot => dot.classList.remove('active'));
    
    let phaseText = '液态';
    let phaseColor = '#ff6b6b';
    let activeIndex = 0;
    
    if (currentSlagTemp > 1350) {
        phaseText = '液态';
        phaseColor = '#ff6b6b';
        activeIndex = 0;
    } else if (currentSlagTemp > 800) {
        phaseText = '凝固中';
        phaseColor = '#feca57';
        activeIndex = 1;
    } else if (glassValue < 50) {
        phaseText = '结晶';
        phaseColor = '#a0a0a0';
        activeIndex = 2;
    } else {
        phaseText = '玻璃态';
        phaseColor = '#48dbfb';
        activeIndex = 3;
    }
    
    phaseDots[activeIndex]?.classList.add('active');
    phaseStatus.innerHTML = `状态: <span style="color: ${phaseColor};">${phaseText}</span> | 玻璃化: <span style="color: #48dbfb;">${glassValue.toFixed(1)}%</span>`;
}

function saveSnapshotToBackend() {
    const data = {
        slagTemp: currentSlagTemp,
        airTempOut: currentAirTempOut,
        glassContent: glassContent,
        recoveryEfficiency: recoveryEfficiency,
        recoveredEnergy: recoveredEnergy,
        coolingRate: coolingRate,
        crystalGrowthTime: crystalGrowthTime,
        uniformityIndex: uniformityIndex,
        sensibleHeatLiquid: sensibleHeatLiquid,
        latentHeat: latentHeat,
        sensibleHeatSolid: sensibleHeatSolid,
        totalAvailableHeat: totalAvailableHeat,
        particleResults: particleDistribution.slice(0, 10)
    };
    
    fetch('/api/save-snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    }).catch(err => console.log('保存快照失败:', err));
}

function loadHistory() {
    fetch('/api/snapshots?limit=10')
        .then(res => res.json())
        .then(data => {
            const historyList = document.getElementById('historyList');
            if (data.length === 0) {
                historyList.innerHTML = '<div class="empty-history">暂无数据</div>';
                return;
            }
            
            historyList.innerHTML = data.map(item => {
                const uniformity = item.uniformity_index ? item.uniformity_index.toFixed(0) : '-';
                const totalHeat = item.total_available_heat ? item.total_available_heat.toFixed(2) : '-';
                return `
                <div class="history-item">
                    <div class="history-time">${new Date(item.timestamp).toLocaleTimeString()}</div>
                    <div class="history-data">
                        <span style="color: #48dbfb;">${item.recovery_efficiency.toFixed(1)}%</span>
                        <span style="color: #feca57;">${item.glass_content.toFixed(1)}% 玻璃</span>
                    </div>
                    <div class="history-data" style="font-size: 0.75rem; margin-top: 4px;">
                        <span style="color: #a0a0a0;">均匀性: ${uniformity}%</span>
                        <span style="color: #a0a0a0;">总热量: ${totalHeat} kJ</span>
                    </div>
                </div>
            `}).join('');
        })
        .catch(err => console.log('加载历史失败:', err));
}

document.getElementById('slagTemp').addEventListener('input', (e) => {
    const value = e.target.value;
    document.getElementById('slagTempValue').textContent = value;
    initialSlagTemp = parseFloat(value);
    if (!isSimulating) {
        currentSlagTemp = initialSlagTemp;
        updateDataDisplay();
    }
});

document.getElementById('airVelocity').addEventListener('input', (e) => {
    const value = e.target.value;
    document.getElementById('airVelocityValue').textContent = parseFloat(value).toFixed(1);
    airVelocity = parseFloat(value);
});

let usePopulationBalance = true;
let showRadialGradient = true;

document.getElementById('modelType').addEventListener('change', (e) => {
    usePopulationBalance = e.target.value === 'population';
});

document.getElementById('showRadialGradient').addEventListener('change', (e) => {
    showRadialGradient = e.target.checked;
});

document.getElementById('startBtn').addEventListener('click', () => {
    if (!isSimulating) {
        isSimulating = true;
        initSlagParticles();
        initAirParticles();
        
        const apiEndpoint = usePopulationBalance ? '/api/population-balance' : '/api/calculate';
        fetch(apiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                slagTemperature: initialSlagTemp,
                airVelocity: airVelocity,
                particleCount: 15,
                simulationTime: 10
            })
        }).then(res => res.json())
          .then(data => {
              if (data.particleResults) {
                  particleDistribution = data.particleResults;
              }
              if (data.particleTemperatureDistribution) {
                  temperatureDistribution = data.particleTemperatureDistribution;
              }
              if (data.timeSeries) {
                  timeSeriesData = data.timeSeries;
              }
          }).catch(err => console.log('API调用失败:', err));
    }
});

document.getElementById('pauseBtn').addEventListener('click', () => {
    isSimulating = !isSimulating;
    document.getElementById('pauseBtn').textContent = isSimulating ? '⏸ 暂停' : '▶ 继续';
    
    if (!isSimulating) {
        saveSnapshotToBackend();
        loadHistory();
    }
});

document.getElementById('resetBtn').addEventListener('click', () => {
    isSimulating = false;
    simulationTime = 0;
    currentSlagTemp = initialSlagTemp;
    currentAirTempOut = 25;
    glassContent = 0;
    recoveryEfficiency = 0;
    recoveredEnergy = 0;
    coolingRate = 0;
    crystalGrowthTime = 0;
    uniformityIndex = 100;
    sensibleHeatLiquid = 0;
    latentHeat = 0;
    sensibleHeatSolid = 0;
    totalAvailableHeat = 0;
    
    initSlagParticles();
    initAirParticles();
    updateDataDisplay();
    document.getElementById('pauseBtn').textContent = '⏸ 暂停';
});

function init() {
    initSlagParticles();
    initAirParticles();
    updateDataDisplay();
    loadHistory();
    render();
}

init();
