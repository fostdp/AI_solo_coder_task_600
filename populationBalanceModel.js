const SLAG_DENSITY = 2700;
const SLAG_THERMAL_CONDUCTIVITY = 1.2;
const SLAG_SPECIFIC_HEAT_LIQUID = 1.2;
const SLAG_SPECIFIC_HEAT_SOLID = 0.85;
const SLAG_LATENT_HEAT = 400000;
const SLAG_MELT_TEMP = 1350;
const SLAG_GLASS_TRANSITION_TEMP = 800;
const CRITICAL_COOLING_RATE = 100;

const AIR_DENSITY = 1.204;
const AIR_SPECIFIC_HEAT = 1005;
const AIR_THERMAL_CONDUCTIVITY = 0.026;
const AIR_VISCOSITY = 1.81e-5;
const AIR_PRANDTL = 0.707;
const AIR_INLET_TEMP = 25;

const NUM_RADIAL_LAYERS = 10;

class SlagParticle {
  constructor(diameter, initialTemp) {
    this.diameter = diameter;
    this.radius = diameter / 2;
    this.initialTemp = initialTemp;
    this.mass = (4 / 3) * Math.PI * Math.pow(this.radius, 3) * SLAG_DENSITY;
    this.surfaceArea = 4 * Math.PI * Math.pow(this.radius, 2);
    
    this.radialLayers = [];
    this.initRadialLayers(initialTemp);
    
    this.coolingRate = 0;
    this.coolingRateHistory = [];
    this.glassContent = 95;
    this.crystalFraction = 0;
    this.crystalGrowthTime = 0;
    this.phase = 'liquid';
  }
  
  initRadialLayers(initialTemp) {
    const layerThickness = this.radius / NUM_RADIAL_LAYERS;
    
    for (let i = 0; i < NUM_RADIAL_LAYERS; i++) {
      const rInner = i * layerThickness;
      const rOuter = (i + 1) * layerThickness;
      const rMid = (rInner + rOuter) / 2;
      
      const volume = (4 / 3) * Math.PI * (Math.pow(rOuter, 3) - Math.pow(rInner, 3));
      const mass = volume * SLAG_DENSITY;
      const innerArea = 4 * Math.PI * Math.pow(rInner, 2);
      const outerArea = 4 * Math.PI * Math.pow(rOuter, 2);
      
      this.radialLayers.push({
        index: i,
        rInner,
        rOuter,
        rMid,
        volume,
        mass,
        innerArea,
        outerArea,
        temperature: initialTemp,
        prevTemperature: initialTemp,
        phase: 'liquid',
        crystalFraction: 0,
        glassContent: 95
      });
    }
  }
  
  getSurfaceTemperature() {
    return this.radialLayers[NUM_RADIAL_LAYERS - 1].temperature;
  }
  
  getCoreTemperature() {
    return this.radialLayers[0].temperature;
  }
  
  getAverageTemperature() {
    let totalMass = 0;
    let totalEnergy = 0;
    
    this.radialLayers.forEach(layer => {
      totalMass += layer.mass;
      totalEnergy += layer.mass * layer.temperature;
    });
    
    return totalMass > 0 ? totalEnergy / totalMass : 0;
  }
  
  getTemperatureGradient() {
    return this.getCoreTemperature() - this.getSurfaceTemperature();
  }
  
  calculateHeatTransferCoeff(airVelocity) {
    const Re = (airVelocity * this.diameter) / AIR_VISCOSITY;
    const Nu = 2 + 0.6 * Math.pow(Re, 0.5) * Math.pow(AIR_PRANDTL, 1 / 3);
    return (Nu * AIR_THERMAL_CONDUCTIVITY) / this.diameter;
  }
  
  updateRadialHeatTransfer(dt, h, airTemp) {
    const k = SLAG_THERMAL_CONDUCTIVITY;
    const maxTempChange = 50 * dt;
    
    this.radialLayers.forEach(layer => {
      layer.prevTemperature = layer.temperature;
    });
    
    for (let i = 0; i < NUM_RADIAL_LAYERS; i++) {
      const layer = this.radialLayers[i];
      const cp = this.getEffectiveSpecificHeat(layer.temperature);
      
      let heatIn = 0;
      let heatOut = 0;
      
      if (i > 0) {
        const innerLayer = this.radialLayers[i - 1];
        const deltaTInner = innerLayer.prevTemperature - layer.prevTemperature;
        const rInterface = layer.rInner;
        const areaInterface = 4 * Math.PI * Math.pow(rInterface, 2);
        const dist = layer.rMid - innerLayer.rMid;
        heatIn = k * areaInterface * Math.max(-1000, Math.min(1000, deltaTInner / Math.max(0.0001, dist)));
      }
      
      if (i < NUM_RADIAL_LAYERS - 1) {
        const outerLayer = this.radialLayers[i + 1];
        const deltaTOuter = layer.prevTemperature - outerLayer.prevTemperature;
        const rInterface = layer.rOuter;
        const areaInterface = 4 * Math.PI * Math.pow(rInterface, 2);
        const dist = outerLayer.rMid - layer.rMid;
        heatOut = k * areaInterface * Math.max(-1000, Math.min(1000, deltaTOuter / Math.max(0.0001, dist)));
      } else {
        const deltaTSurface = layer.prevTemperature - airTemp;
        heatOut = h * layer.outerArea * Math.max(0, deltaTSurface);
      }
      
      const netHeat = (heatIn - heatOut) * dt;
      const heatCapacity = layer.mass * cp * 1000;
      let tempChange = netHeat / Math.max(0.001, heatCapacity);
      
      tempChange = Math.max(-maxTempChange, Math.min(maxTempChange, tempChange));
      layer.temperature = Math.max(airTemp, Math.min(2000, layer.prevTemperature + tempChange));
      
      this.updateLayerPhase(layer, dt);
    }
    
    const avgTemp = this.getAverageTemperature();
    const avgTempPrev = this.radialLayers.reduce((sum, l) => sum + l.prevTemperature, 0) / NUM_RADIAL_LAYERS;
    this.coolingRate = Math.max(0, Math.min(5000, (avgTempPrev - avgTemp) / dt));
    this.coolingRateHistory.push({
      time: Date.now(),
      rate: this.coolingRate
    });
    if (this.coolingRateHistory.length > 100) {
      this.coolingRateHistory.shift();
    }
  }
  
  getEffectiveSpecificHeat(temperature) {
    if (temperature > SLAG_MELT_TEMP) {
      return SLAG_SPECIFIC_HEAT_LIQUID;
    } else if (temperature < SLAG_GLASS_TRANSITION_TEMP) {
      return SLAG_SPECIFIC_HEAT_SOLID;
    } else {
      const phaseFraction = (temperature - SLAG_GLASS_TRANSITION_TEMP) / 
                           (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP);
      return SLAG_SPECIFIC_HEAT_SOLID + 
             phaseFraction * (SLAG_SPECIFIC_HEAT_LIQUID - SLAG_SPECIFIC_HEAT_SOLID) +
             SLAG_LATENT_HEAT / (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) / 1000 * 0.1;
    }
  }
  
  updateLayerPhase(layer, dt) {
    if (layer.temperature > SLAG_MELT_TEMP) {
      layer.phase = 'liquid';
      layer.crystalFraction = 0;
      layer.glassContent = 95;
    } else if (layer.temperature < SLAG_GLASS_TRANSITION_TEMP) {
      layer.phase = layer.glassContent > 50 ? 'glass' : 'crystalline';
    } else {
      layer.phase = 'mushy';
      this.crystalGrowthTime += dt;
      
      const coolingRatio = Math.min(1, this.coolingRate / CRITICAL_COOLING_RATE);
      const growthRate = 2.0 * (1 - coolingRatio) * Math.max(0, 1 - layer.crystalFraction);
      layer.crystalFraction = Math.min(0.98, layer.crystalFraction + growthRate * dt);
      layer.glassContent = Math.max(2, (1 - layer.crystalFraction) * 100);
    }
  }
  
  updateGlobalPhaseProperties() {
    let totalMass = 0;
    let totalCrystalMass = 0;
    let totalGlassMass = 0;
    
    this.radialLayers.forEach(layer => {
      totalMass += layer.mass;
      totalCrystalMass += layer.mass * layer.crystalFraction;
      totalGlassMass += layer.mass * layer.glassContent / 100;
    });
    
    this.crystalFraction = totalMass > 0 ? totalCrystalMass / totalMass : 0;
    this.glassContent = totalMass > 0 ? (totalGlassMass / totalMass) * 100 : 0;
    
    if (this.getAverageTemperature() > SLAG_MELT_TEMP) {
      this.phase = 'liquid';
    } else if (this.glassContent > 50) {
      this.phase = 'glass';
    } else {
      this.phase = 'crystalline';
    }
  }
  
  getDetailedResults() {
    return {
      diameter: this.diameter,
      mass: this.mass,
      surfaceArea: this.surfaceArea,
      avgTemperature: this.getAverageTemperature(),
      coreTemperature: this.getCoreTemperature(),
      surfaceTemperature: this.getSurfaceTemperature(),
      temperatureGradient: this.getTemperatureGradient(),
      coolingRate: this.coolingRate,
      glassContent: this.glassContent,
      crystalFraction: this.crystalFraction,
      crystalGrowthTime: this.crystalGrowthTime,
      phase: this.phase,
      radialProfiles: this.radialLayers.map(l => ({
        radius: l.rMid,
        temperature: l.temperature,
        crystalFraction: l.crystalFraction,
        glassContent: l.glassContent,
        phase: l.phase
      }))
    };
  }
}

class PopulationBalanceModel {
  constructor() {
    this.particles = [];
    this.timeStep = 0.01;
    this.totalTime = 0;
    this.airTempOut = AIR_INLET_TEMP;
    this.totalHeatTransferred = 0;
  }
  
  generateParticleDistribution(count, minDiameter = 0.0005, maxDiameter = 0.005) {
    this.particles = [];
    
    const meanDiameter = (minDiameter + maxDiameter) / 2;
    const stdDev = (maxDiameter - minDiameter) / 4;
    
    for (let i = 0; i < count; i++) {
      const u1 = Math.random();
      const u2 = Math.random();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      let diameter = meanDiameter + z * stdDev;
      diameter = Math.max(minDiameter, Math.min(maxDiameter, diameter));
      
      const volume = (4 / 3) * Math.PI * Math.pow(diameter / 2, 3);
      const mass = volume * SLAG_DENSITY;
      
      this.particles.push({
        id: i,
        diameter,
        mass,
        volume,
        volumeFraction: 0,
        particle: null
      });
    }
    
    const totalVolume = this.particles.reduce((sum, p) => sum + p.volume, 0);
    this.particles.forEach(p => {
      p.volumeFraction = totalVolume > 0 ? p.volume / totalVolume : 1 / count;
    });
    
    return this.particles;
  }
  
  initializeParticles(initialTemp) {
    this.particles.forEach(p => {
      p.particle = new SlagParticle(p.diameter, initialTemp);
    });
  }
  
  calculateAverageHeatTransferCoeff(airVelocity) {
    let totalArea = 0;
    let weightedH = 0;
    
    this.particles.forEach(p => {
      const h = p.particle.calculateHeatTransferCoeff(airVelocity);
      const area = p.particle.surfaceArea;
      weightedH += h * area;
      totalArea += area;
    });
    
    return totalArea > 0 ? weightedH / totalArea : 0;
  }
  
  simulateStep(airVelocity, dt) {
    let stepHeatTransferred = 0;
    const airVolumeFlow = airVelocity * 0.1;
    const airMassFlow = AIR_DENSITY * airVolumeFlow;
    
    this.particles.forEach(p => {
      const h = p.particle.calculateHeatTransferCoeff(airVelocity);
      const beforeTemp = p.particle.getAverageTemperature();
      p.particle.updateRadialHeatTransfer(dt, h, this.airTempOut);
      const afterTemp = p.particle.getAverageTemperature();
      
      const cp = p.particle.getEffectiveSpecificHeat((beforeTemp + afterTemp) / 2);
      const tempDrop = Math.max(0, beforeTemp - afterTemp);
      const particleHeat = p.mass * cp * tempDrop * 1000;
      stepHeatTransferred += particleHeat * p.volumeFraction;
      
      p.particle.updateGlobalPhaseProperties();
    });
    
    stepHeatTransferred = Math.max(0, stepHeatTransferred);
    this.totalHeatTransferred += stepHeatTransferred;
    
    const airTempRise = stepHeatTransferred / Math.max(0.01, airMassFlow * AIR_SPECIFIC_HEAT);
    this.airTempOut = Math.min(200, AIR_INLET_TEMP + airTempRise);
    
    this.totalTime += dt;
    
    return {
      time: this.totalTime,
      heatTransferred: stepHeatTransferred,
      totalHeatTransferred: this.totalHeatTransferred,
      airTempOut: this.airTempOut
    };
  }
  
  simulate(initialSlagTemp, airVelocity, totalTime, dt = 0.01) {
    this.initializeParticles(initialSlagTemp);
    this.totalHeatTransferred = 0;
    this.totalTime = 0;
    this.airTempOut = AIR_INLET_TEMP;
    
    const steps = Math.ceil(totalTime / dt);
    const timeSeries = [];
    
    for (let i = 0; i < steps; i++) {
      const stepResult = this.simulateStep(airVelocity, dt);
      
      if (i % Math.max(1, Math.floor(steps / 100)) === 0 || i === steps - 1) {
        const systemState = this.calculateSystemState();
        timeSeries.push({
          time: this.totalTime,
          slagTemp: systemState.avgTemp,
          airTempOut: this.airTempOut,
          coolingRate: systemState.avgCoolingRate,
          glassContent: systemState.avgGlassContent,
          recoveryEfficiency: this.calculateInstantEfficiency(initialSlagTemp),
          recoveredEnergy: this.totalHeatTransferred / 1000,
          crystalGrowthTime: systemState.avgCrystalTime
        });
      }
    }
    
    return this.getFinalResults(timeSeries);
  }
  
  calculateSystemState() {
    let totalMass = 0;
    let weightedTemp = 0;
    let weightedCoolingRate = 0;
    let weightedGlassContent = 0;
    let weightedCrystalTime = 0;
    
    this.particles.forEach(p => {
      totalMass += p.mass;
      weightedTemp += p.mass * p.particle.getAverageTemperature();
      weightedCoolingRate += p.mass * p.particle.coolingRate;
      weightedGlassContent += p.mass * p.particle.glassContent;
      weightedCrystalTime += p.mass * p.particle.crystalGrowthTime;
    });
    
    return {
      avgTemp: totalMass > 0 ? weightedTemp / totalMass : 0,
      avgCoolingRate: totalMass > 0 ? weightedCoolingRate / totalMass : 0,
      avgGlassContent: totalMass > 0 ? weightedGlassContent / totalMass : 0,
      avgCrystalTime: totalMass > 0 ? weightedCrystalTime / totalMass : 0
    };
  }
  
  calculateInstantEfficiency(initialTemp) {
    const totalMass = this.particles.reduce((sum, p) => sum + p.mass, 0);
    const theoreticalMaxHeat = totalMass * SLAG_SPECIFIC_HEAT_LIQUID * (initialTemp - AIR_INLET_TEMP) * 1000;
    return theoreticalMaxHeat > 0 ? 
      Math.min(95, (this.totalHeatTransferred / theoreticalMaxHeat) * 100) : 0;
  }
  
  getParticleSummary() {
    return this.particles.map(p => ({
      id: p.id,
      diameter: p.diameter,
      volumeFraction: p.volumeFraction,
      avgTemp: p.particle.getAverageTemperature(),
      coolingRate: p.particle.coolingRate,
      glassContent: p.particle.glassContent,
      phase: p.particle.phase
    }));
  }
  
  getFinalResults(timeSeries) {
    let totalMass = 0;
    let weightedGlassContent = 0;
    let weightedCoolingRate = 0;
    let weightedTemp = 0;
    let totalCrystalGrowthTime = 0;
    
    this.particles.forEach(p => {
      totalMass += p.mass;
      weightedGlassContent += p.mass * p.particle.glassContent;
      weightedCoolingRate += p.mass * p.particle.coolingRate;
      weightedTemp += p.mass * p.particle.getAverageTemperature();
      totalCrystalGrowthTime += p.mass * p.particle.crystalGrowthTime;
    });
    
    const finalSlagTemp = totalMass > 0 ? weightedTemp / totalMass : 0;
    const avgGlassContent = totalMass > 0 ? weightedGlassContent / totalMass : 0;
    const avgCoolingRate = totalMass > 0 ? weightedCoolingRate / totalMass : 0;
    const avgCrystalGrowthTime = totalMass > 0 ? totalCrystalGrowthTime / totalMass : 0;
    
    const initialTemp = this.particles[0]?.particle?.initialTemp || 1500;
    const cp = SLAG_SPECIFIC_HEAT_LIQUID;
    const theoreticalMaxHeat = totalMass * cp * (initialTemp - AIR_INLET_TEMP) * 1000;
    const actualHeat = Math.min(theoreticalMaxHeat * 0.95, this.totalHeatTransferred);
    
    const recoveryEfficiency = theoreticalMaxHeat > 0 ? 
      Math.min(95, (actualHeat / theoreticalMaxHeat) * 100) : 0;
    
    this.totalHeatTransferred = actualHeat;
    const uniformityIndex = this.calculateUniformityIndex();
    
    const heatBalance = this.calculateDetailedHeatBalance(finalSlagTemp);
    
    return {
      slagTemp: finalSlagTemp,
      airTempOut: Math.max(AIR_INLET_TEMP, this.airTempOut),
      glassContent: Math.min(98, Math.max(2, avgGlassContent)),
      recoveryEfficiency: Math.min(95, Math.max(0, recoveryEfficiency)),
      recoveredEnergy: this.totalHeatTransferred / 1000,
      coolingRate: avgCoolingRate,
      crystalGrowthTime: avgCrystalGrowthTime,
      uniformityIndex,
      particleCount: this.particles.length,
      ...heatBalance,
      timeSeries: timeSeries,
      particleTemperatureDistribution: this.getTemperatureDistribution(),
      particleResults: this.particles.map(p => ({
        ...p.particle.getDetailedResults(),
        volumeFraction: p.volumeFraction
      }))
    };
  }
  
  getTemperatureDistribution() {
    const bins = [
      { min: 0, max: 400, count: 0, label: '< 400°C' },
      { min: 400, max: 800, count: 0, label: '400-800°C' },
      { min: 800, max: 1200, count: 0, label: '800-1200°C' },
      { min: 1200, max: 1400, count: 0, label: '1200-1400°C' },
      { min: 1400, max: 2000, count: 0, label: '> 1400°C' }
    ];
    
    this.particles.forEach(p => {
      const temp = p.particle.getAverageTemperature();
      const bin = bins.find(b => temp >= b.min && temp < b.max);
      if (bin) bin.count++;
    });
    
    return bins.map(b => ({
      label: b.label,
      count: b.count,
      percentage: (b.count / this.particles.length * 100).toFixed(1)
    }));
  }
  
  calculateUniformityIndex() {
    const glassContents = this.particles.map(p => p.particle.glassContent);
    if (glassContents.length < 2) return 100;
    
    const avg = glassContents.reduce((a, b) => a + b, 0) / glassContents.length;
    const variance = glassContents.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / glassContents.length;
    const stdDev = Math.sqrt(variance);
    
    return Math.max(0, 100 - (stdDev / Math.max(1, avg) * 50));
  }
  
  calculateDetailedHeatBalance(finalSlagTemp) {
    let sensibleHeatLiquid = 0;
    let latentHeat = 0;
    let sensibleHeatSolid = 0;
    
    this.particles.forEach(p => {
      const particle = p.particle;
      const mass = p.mass;
      
      particle.radialLayers.forEach(layer => {
        if (layer.temperature > SLAG_MELT_TEMP) {
          sensibleHeatLiquid += layer.mass * SLAG_SPECIFIC_HEAT_LIQUID * 
                               (layer.temperature - SLAG_MELT_TEMP) / 1000;
          sensibleHeatSolid += layer.mass * SLAG_SPECIFIC_HEAT_SOLID * 
                               (SLAG_MELT_TEMP - AIR_INLET_TEMP) / 1000;
        } else if (layer.temperature > SLAG_GLASS_TRANSITION_TEMP) {
          const liquidFraction = (layer.temperature - SLAG_GLASS_TRANSITION_TEMP) / 
                                (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP);
          sensibleHeatLiquid += layer.mass * SLAG_SPECIFIC_HEAT_LIQUID * 
                               (layer.temperature - SLAG_GLASS_TRANSITION_TEMP) * liquidFraction / 1000;
          latentHeat += layer.mass * SLAG_LATENT_HEAT * (1 - layer.crystalFraction) * 
                        (1 - liquidFraction) / 1000000;
          sensibleHeatSolid += layer.mass * SLAG_SPECIFIC_HEAT_SOLID * 
                               (SLAG_GLASS_TRANSITION_TEMP - AIR_INLET_TEMP) / 1000;
        } else {
          sensibleHeatSolid += layer.mass * SLAG_SPECIFIC_HEAT_SOLID * 
                               (layer.temperature - AIR_INLET_TEMP) / 1000;
        }
      });
    });
    
    const totalAvailableHeat = sensibleHeatLiquid + latentHeat + sensibleHeatSolid;
    
    return {
      sensibleHeatLiquid,
      latentHeat,
      sensibleHeatSolid,
      totalAvailableHeat,
      airHeatCapacity: AIR_SPECIFIC_HEAT * AIR_DENSITY
    };
  }
}

function simulatePopulationBalance(initialSlagTemp, airVelocity, particleCount = 15, totalTime = 10) {
  const pbm = new PopulationBalanceModel();
  pbm.generateParticleDistribution(particleCount, 0.0005, 0.005);
  return pbm.simulate(initialSlagTemp, airVelocity, totalTime, 0.02);
}

module.exports = {
  PopulationBalanceModel,
  SlagParticle,
  simulatePopulationBalance,
  SLAG_MELT_TEMP,
  SLAG_GLASS_TRANSITION_TEMP,
  CRITICAL_COOLING_RATE,
  AIR_INLET_TEMP,
  NUM_RADIAL_LAYERS
};
