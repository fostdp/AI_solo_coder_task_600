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

function calculateSlagVolume(diameter = SLAG_DIAMETER_AVG) {
  const radius = diameter / 2;
  return (4 / 3) * Math.PI * Math.pow(radius, 3);
}

function calculateSlagMass(diameter = SLAG_DIAMETER_AVG) {
  return SLAG_DENSITY * calculateSlagVolume(diameter);
}

function calculateSlagSurfaceArea(diameter = SLAG_DIAMETER_AVG) {
  const radius = diameter / 2;
  return 4 * Math.PI * Math.pow(radius, 2);
}

function generateParticleSizeDistribution(count = 10) {
  const particles = [];
  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const diameter = SLAG_DIAMETER_MIN + Math.pow(u, 0.7) * (SLAG_DIAMETER_MAX - SLAG_DIAMETER_MIN);
    particles.push({
      diameter: diameter,
      mass: calculateSlagMass(diameter),
      surfaceArea: calculateSlagSurfaceArea(diameter),
      volumeFraction: 1 / count
    });
  }
  return particles.sort((a, b) => a.diameter - b.diameter);
}

function calculateHeatTransferCoeff(airVelocity) {
  return HEAT_TRANSFER_COEFF_BASE * (1 + 0.3 * Math.sqrt(airVelocity));
}

function calculateEffectiveSpecificHeat(slagTemp) {
  if (slagTemp > SLAG_MELT_TEMP) {
    return SLAG_SPECIFIC_HEAT_LIQUID;
  } else if (slagTemp >= SLAG_GLASS_TRANSITION_TEMP) {
    return SLAG_SPECIFIC_HEAT_LIQUID + SLAG_LATENT_HEAT / (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP);
  } else {
    return SLAG_SPECIFIC_HEAT_SOLID;
  }
}

function calculateNoseTemperature() {
  return (SLAG_MELT_TEMP + SLAG_GLASS_TRANSITION_TEMP) / 2;
}

function calculateCriticalNoseTime() {
  return 0.5;
}

function calculateTimeAtTemperature(temp, coolingRate) {
  if (temp <= SLAG_GLASS_TRANSITION_TEMP || temp >= SLAG_MELT_TEMP) {
    return 0;
  }
  return (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) / Math.max(1, coolingRate);
}

function calculateTTTGrowthFactor(temp, timeAtTemp) {
  const noseTemp = calculateNoseTemperature();
  const noseTime = calculateCriticalNoseTime();
  
  const tempFactor = Math.exp(-Math.pow((temp - noseTemp) / 150, 2));
  const timeFactor = 1 - Math.exp(-timeAtTemp / noseTime);
  
  return tempFactor * timeFactor;
}

function calculateGlassContent(coolingRate, crystalGrowthTime = 0) {
  if (coolingRate >= CRITICAL_COOLING_RATE) {
    return 95;
  }
  
  const coolingRatio = coolingRate / CRITICAL_COOLING_RATE;
  const timeWindow = (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) / Math.max(1, coolingRate);
  
  const effectiveGrowthTime = timeWindow + crystalGrowthTime;
  const sharpnessFactor = 5;
  const crystalFraction = Math.min(0.98, 1 - Math.exp(-effectiveGrowthTime / 0.3 * Math.pow(1 - coolingRatio, 1.5) * sharpnessFactor));
  
  const glassContent = (1 - crystalFraction) * 100;
  return Math.max(2, Math.min(95, glassContent));
}

function calculateGlassContentDistribution(particles, coolingRates) {
  let totalGlassMass = 0;
  let totalMass = 0;
  const results = [];
  
  particles.forEach((particle, index) => {
    const coolingRate = coolingRates[index] || coolingRates[0];
    const glassContent = calculateGlassContent(coolingRate);
    const glassMass = particle.mass * glassContent / 100;
    
    totalGlassMass += glassMass;
    totalMass += particle.mass;
    
    results.push({
      diameter: particle.diameter,
      coolingRate: coolingRate,
      glassContent: glassContent
    });
  });
  
  return {
    avgGlassContent: totalMass > 0 ? (totalGlassMass / totalMass * 100) : 0,
    particleResults: results,
    uniformityIndex: calculateUniformityIndex(results.map(r => r.glassContent))
  };
}

function calculateUniformityIndex(values) {
  if (values.length < 2) return 100;
  
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  
  return Math.max(0, 100 - (stdDev / avg * 100));
}

function calculateCoolingRate(initialTemp, finalTemp, timeSeconds) {
  return (initialTemp - finalTemp) / timeSeconds;
}

function calculateCoolingRateForDiameter(diameter, airVelocity, initialTemp) {
  const h = calculateHeatTransferCoeff(airVelocity);
  const mass = calculateSlagMass(diameter);
  const surfaceArea = calculateSlagSurfaceArea(diameter);
  const cp = SLAG_SPECIFIC_HEAT_LIQUID;
  
  const BiotNumber = h * (diameter / 2) / (1.2 * 1000);
  const timeConstant = (mass * cp * 1000) / (h * surfaceArea);
  
  return (initialTemp - SLAG_GLASS_TRANSITION_TEMP) / (timeConstant * 3);
}

function simulateHeatTransfer(initialSlagTemp, airVelocity, timeStep, totalTime, diameter = SLAG_DIAMETER_AVG) {
  let slagTemp = initialSlagTemp;
  let airTempOut = AIR_INLET_TEMP;
  const slagMass = calculateSlagMass(diameter);
  const surfaceArea = calculateSlagSurfaceArea(diameter);
  const h = calculateHeatTransferCoeff(airVelocity);
  const airVolumeFlow = airVelocity * 0.1;
  const airMassFlow = AIR_DENSITY * airVolumeFlow;
  
  let totalHeatTransferred = 0;
  let finalCoolingRate = 0;
  let crystalGrowthTime = 0;
  const steps = Math.ceil(totalTime / timeStep);
  let prevTemp = slagTemp;

  for (let i = 0; i < steps; i++) {
    const deltaT = slagTemp - airTempOut;
    if (deltaT <= 0) break;

    const heatTransferRate = h * surfaceArea * deltaT;
    const heatTransferred = heatTransferRate * timeStep;
    
    const cpEff = calculateEffectiveSpecificHeat(slagTemp);
    const slagTempDrop = heatTransferred / (slagMass * cpEff * 1000);
    slagTemp -= slagTempDrop;
    
    const airTempRise = heatTransferred / (airMassFlow * AIR_SPECIFIC_HEAT * 1000);
    airTempOut = AIR_INLET_TEMP + airTempRise;
    
    totalHeatTransferred += heatTransferred;
    
    if (slagTemp < SLAG_MELT_TEMP && slagTemp > SLAG_GLASS_TRANSITION_TEMP) {
      crystalGrowthTime += timeStep;
    }
    
    if (i === steps - 1) {
      finalCoolingRate = calculateCoolingRate(prevTemp, slagTemp, timeStep);
    }
    prevTemp = slagTemp;
  }

  const glassContent = calculateGlassContent(finalCoolingRate, crystalGrowthTime);
  const initialTotalEnergy = slagMass * SLAG_SPECIFIC_HEAT_LIQUID * (initialSlagTemp - AIR_INLET_TEMP) * 1000;
  const recoveryEfficiency = initialTotalEnergy > 0 ? (totalHeatTransferred / initialTotalEnergy) * 100 : 0;

  return {
    slagTemp: Math.max(AIR_INLET_TEMP, slagTemp),
    airTempOut: Math.min(slagTemp, airTempOut),
    glassContent: Math.min(98, Math.max(2, glassContent)),
    recoveryEfficiency: Math.min(95, Math.max(0, recoveryEfficiency)),
    recoveredEnergy: totalHeatTransferred / 1000,
    coolingRate: finalCoolingRate,
    crystalGrowthTime: crystalGrowthTime,
    heatTransferRate: h * surfaceArea * (initialSlagTemp - AIR_INLET_TEMP)
  };
}

function simulateHeatTransferWithDistribution(initialSlagTemp, airVelocity, timeStep, totalTime) {
  const particles = generateParticleSizeDistribution(15);
  const particleResults = [];
  let totalHeatTransferred = 0;
  let totalMass = 0;
  let totalGlassContentMass = 0;
  let maxAirTempOut = AIR_INLET_TEMP;
  
  particles.forEach(particle => {
    const result = simulateHeatTransfer(
      initialSlagTemp, 
      airVelocity, 
      timeStep, 
      totalTime, 
      particle.diameter
    );
    
    particleResults.push({
      diameter: particle.diameter,
      ...result
    });
    
    totalHeatTransferred += result.recoveredEnergy * 1000 * particle.volumeFraction;
    totalMass += particle.mass;
    totalGlassContentMass += particle.mass * result.glassContent / 100;
    maxAirTempOut = Math.max(maxAirTempOut, result.airTempOut);
  });
  
  const avgSlagTemp = particleResults.reduce((sum, r) => sum + r.slagTemp, 0) / particleResults.length;
  const avgGlassContent = totalMass > 0 ? (totalGlassContentMass / totalMass * 100) : 0;
  const avgCoolingRate = particleResults.reduce((sum, r) => sum + r.coolingRate, 0) / particleResults.length;
  const uniformityIndex = calculateUniformityIndex(particleResults.map(r => r.glassContent));
  
  const initialTotalEnergy = totalMass * SLAG_SPECIFIC_HEAT_LIQUID * (initialSlagTemp - AIR_INLET_TEMP) * 1000;
  const recoveryEfficiency = initialTotalEnergy > 0 ? (totalHeatTransferred / initialTotalEnergy) * 100 : 0;
  
  return {
    slagTemp: avgSlagTemp,
    airTempOut: maxAirTempOut,
    glassContent: avgGlassContent,
    recoveryEfficiency: recoveryEfficiency,
    recoveredEnergy: totalHeatTransferred / 1000,
    coolingRate: avgCoolingRate,
    uniformityIndex: uniformityIndex,
    particleResults: particleResults,
    crystalGrowthTime: particleResults[0].crystalGrowthTime
  };
}

function calculateSteadyState(initialSlagTemp, airVelocity) {
  return simulateHeatTransfer(initialSlagTemp, airVelocity, 0.1, 10);
}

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

function calculateSteadyStateWithDistribution(initialSlagTemp, airVelocity) {
  return simulateHeatTransferWithDistribution(initialSlagTemp, airVelocity, 0.1, 10);
}

function calculateDetailedHeatBalance(initialSlagTemp, finalSlagTemp, airVelocity, massFlowRate = 1) {
  const slagMass = massFlowRate;
  const cpLiquid = SLAG_SPECIFIC_HEAT_LIQUID;
  const cpSolid = SLAG_SPECIFIC_HEAT_SOLID;
  
  let sensibleHeatLiquid = 0;
  let latentHeat = 0;
  let sensibleHeatSolid = 0;
  
  if (initialSlagTemp > SLAG_MELT_TEMP) {
    if (finalSlagTemp > SLAG_MELT_TEMP) {
      sensibleHeatLiquid = slagMass * cpLiquid * (initialSlagTemp - finalSlagTemp);
    } else {
      sensibleHeatLiquid = slagMass * cpLiquid * (initialSlagTemp - SLAG_MELT_TEMP);
      latentHeat = slagMass * SLAG_LATENT_HEAT;
      
      if (finalSlagTemp > SLAG_GLASS_TRANSITION_TEMP) {
        sensibleHeatSolid = slagMass * cpLiquid * (SLAG_MELT_TEMP - finalSlagTemp);
      } else {
        sensibleHeatSolid = slagMass * cpLiquid * (SLAG_MELT_TEMP - SLAG_GLASS_TRANSITION_TEMP) +
                           slagMass * cpSolid * (SLAG_GLASS_TRANSITION_TEMP - finalSlagTemp);
      }
    }
  } else if (initialSlagTemp > SLAG_GLASS_TRANSITION_TEMP) {
    if (finalSlagTemp > SLAG_GLASS_TRANSITION_TEMP) {
      sensibleHeatSolid = slagMass * cpLiquid * (initialSlagTemp - finalSlagTemp);
    } else {
      sensibleHeatSolid = slagMass * cpLiquid * (initialSlagTemp - SLAG_GLASS_TRANSITION_TEMP) +
                         slagMass * cpSolid * (SLAG_GLASS_TRANSITION_TEMP - finalSlagTemp);
    }
  } else {
    sensibleHeatSolid = slagMass * cpSolid * (initialSlagTemp - finalSlagTemp);
  }
  
  const totalAvailableHeat = sensibleHeatLiquid + latentHeat + sensibleHeatSolid;
  const airVolumeFlow = airVelocity * 1.0;
  const airMassFlow = AIR_DENSITY * airVolumeFlow;
  const airHeatCapacity = airMassFlow * AIR_SPECIFIC_HEAT;
  
  return {
    sensibleHeatLiquid: sensibleHeatLiquid,
    latentHeat: latentHeat,
    sensibleHeatSolid: sensibleHeatSolid,
    totalAvailableHeat: totalAvailableHeat,
    airHeatCapacity: airHeatCapacity,
    airMassFlow: airMassFlow
  };
}

module.exports = {
  simulateHeatTransfer,
  simulateHeatTransferWithDistribution,
  calculateSteadyState,
  calculateSteadyStateWithDistribution,
  calculateGlassContent,
  calculateGlassContentDistribution,
  generateParticleSizeDistribution,
  calculateCoolingRateForDiameter,
  calculateUniformityIndex,
  calculateDetailedHeatBalance,
  getTemperatureColor,
  SLAG_MELT_TEMP,
  SLAG_GLASS_TRANSITION_TEMP,
  SLAG_DIAMETER_AVG,
  SLAG_DIAMETER_MIN,
  SLAG_DIAMETER_MAX,
  AIR_INLET_TEMP,
  CRITICAL_COOLING_RATE
};
