const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDatabase, saveSimulationParams, saveHeatRecoverySnapshot, getRecentSnapshots, getRecentParams } = require('./database');
const { 
  calculateSteadyState, 
  simulateHeatTransfer, 
  calculateSteadyStateWithDistribution,
  simulateHeatTransferWithDistribution,
  calculateDetailedHeatBalance,
  generateParticleSizeDistribution,
  calculateCoolingRateForDiameter,
  SLAG_DIAMETER_AVG,
  SLAG_DIAMETER_MIN,
  SLAG_DIAMETER_MAX,
  CRITICAL_COOLING_RATE
} = require('./heatTransferModel');

const {
  PopulationBalanceModel,
  simulatePopulationBalance,
  NUM_RADIAL_LAYERS
} = require('./populationBalanceModel');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

process.on('uncaughtException', (err) => {
  console.error('未捕获的异常:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('未处理的Promise拒绝:', err);
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: '高炉渣余热回收模拟系统运行正常' });
});

app.post('/api/calculate', async (req, res) => {
  try {
    const { slagTemperature, airVelocity, useDistribution } = req.body;
    
    if (!slagTemperature || !airVelocity) {
      return res.status(400).json({ error: '缺少必要参数' });
    }

    const slagTemp = parseFloat(slagTemperature);
    const airVel = parseFloat(airVelocity);
    
    let result;
    if (useDistribution) {
      result = calculateSteadyStateWithDistribution(slagTemp, airVel);
    } else {
      result = calculateSteadyState(slagTemp, airVel);
    }
    
    const heatBalance = calculateDetailedHeatBalance(
      slagTemp, 
      result.slagTemp, 
      airVel, 
      0.001
    );
    
    const fullResult = {
      ...result,
      ...heatBalance,
      criticalCoolingRate: CRITICAL_COOLING_RATE
    };
    
    await saveSimulationParams(slagTemperature, airVelocity);
    await saveHeatRecoverySnapshot(fullResult);

    res.json(fullResult);
  } catch (error) {
    console.error('计算错误:', error);
    res.status(500).json({ error: '计算过程中发生错误' });
  }
});

app.post('/api/simulate-step', (req, res) => {
  try {
    const { slagTemperature, airVelocity, currentSlagTemp, timeStep } = req.body;
    
    if (!slagTemperature || !airVelocity) {
      return res.status(400).json({ error: '缺少必要参数' });
    }

    const initialTemp = currentSlagTemp || slagTemperature;
    const result = simulateHeatTransfer(parseFloat(initialTemp), parseFloat(airVelocity), parseFloat(timeStep || 0.1), 0.1);

    res.json(result);
  } catch (error) {
    console.error('模拟错误:', error);
    res.status(500).json({ error: '模拟过程中发生错误' });
  }
});

app.post('/api/save-snapshot', async (req, res) => {
  try {
    const snapshotId = await saveHeatRecoverySnapshot(req.body);
    res.json({ success: true, snapshotId });
  } catch (error) {
    console.error('保存快照错误:', error);
    res.status(500).json({ error: '保存快照失败' });
  }
});

app.get('/api/snapshots', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const snapshots = await getRecentSnapshots(limit);
    res.json(snapshots);
  } catch (error) {
    console.error('获取快照错误:', error);
    res.status(500).json({ error: '获取快照失败' });
  }
});

app.get('/api/params', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const params = await getRecentParams(limit);
    res.json(params);
  } catch (error) {
    console.error('获取参数错误:', error);
    res.status(500).json({ error: '获取参数失败' });
  }
});

app.get('/api/particle-distribution', (req, res) => {
  try {
    const count = parseInt(req.query.count) || 15;
    const particles = generateParticleSizeDistribution(count);
    
    const slagTemp = parseFloat(req.query.slagTemp) || 1500;
    const airVelocity = parseFloat(req.query.airVelocity) || 5;
    
    const particlesWithCooling = particles.map(p => ({
      ...p,
      coolingRate: calculateCoolingRateForDiameter(p.diameter, airVelocity, slagTemp)
    }));
    
    res.json({
      particles: particlesWithCooling,
      diameterRange: {
        min: SLAG_DIAMETER_MIN,
        max: SLAG_DIAMETER_MAX,
        avg: SLAG_DIAMETER_AVG
      },
      criticalCoolingRate: CRITICAL_COOLING_RATE
    });
  } catch (error) {
    console.error('获取粒径分布错误:', error);
    res.status(500).json({ error: '获取粒径分布失败' });
  }
});

app.post('/api/heat-balance', (req, res) => {
  try {
    const { initialSlagTemp, finalSlagTemp, airVelocity, massFlowRate } = req.body;
    
    const heatBalance = calculateDetailedHeatBalance(
      parseFloat(initialSlagTemp),
      parseFloat(finalSlagTemp),
      parseFloat(airVelocity),
      parseFloat(massFlowRate || 1)
    );
    
    res.json(heatBalance);
  } catch (error) {
    console.error('热平衡计算错误:', error);
    res.status(500).json({ error: '热平衡计算失败' });
  }
});

app.post('/api/population-balance', async (req, res) => {
  try {
    const { 
      slagTemperature, 
      airVelocity, 
      particleCount = 15,
      simulationTime = 10,
      saveSnapshot = true
    } = req.body;
    
    const result = simulatePopulationBalance(
      parseFloat(slagTemperature),
      parseFloat(airVelocity),
      parseInt(particleCount),
      parseFloat(simulationTime)
    );
    
    if (saveSnapshot) {
      await saveHeatRecoverySnapshot({
        slagTemp: result.slagTemp,
        airTempOut: result.airTempOut,
        glassContent: result.glassContent,
        recoveryEfficiency: result.recoveryEfficiency,
        recoveredEnergy: result.recoveredEnergy,
        coolingRate: result.coolingRate,
        crystalGrowthTime: result.crystalGrowthTime,
        uniformityIndex: result.uniformityIndex,
        sensibleHeatLiquid: result.sensibleHeatLiquid,
        latentHeat: result.latentHeat,
        sensibleHeatSolid: result.sensibleHeatSolid,
        totalAvailableHeat: result.totalAvailableHeat,
        airHeatCapacity: result.airHeatCapacity,
        particleResults: result.particleResults
      });
    }
    
    res.json({
      ...result,
      radialLayers: NUM_RADIAL_LAYERS,
      modelType: 'population-balance'
    });
  } catch (error) {
    console.error('粒群平衡计算错误:', error);
    res.status(500).json({ error: '粒群平衡计算失败' });
  }
});

app.post('/api/particle-radial-profile', (req, res) => {
  try {
    const { diameter, initialTemp, airVelocity, dt = 0.02, totalTime = 5 } = req.body;
    const { SlagParticle } = require('./populationBalanceModel');
    
    const particle = new SlagParticle(parseFloat(diameter), parseFloat(initialTemp));
    const h = particle.calculateHeatTransferCoeff(parseFloat(airVelocity));
    
    const steps = Math.ceil(parseFloat(totalTime) / parseFloat(dt));
    const profileHistory = [];
    
    for (let i = 0; i < steps; i++) {
      particle.updateRadialHeatTransfer(parseFloat(dt), h, 25);
      particle.updateGlobalPhaseProperties();
      
      if (i % Math.max(1, Math.floor(steps / 20)) === 0 || i === steps - 1) {
        profileHistory.push({
          time: i * parseFloat(dt),
          profiles: particle.radialLayers.map(l => ({
            radius: l.rMid,
            temperature: l.temperature,
            crystalFraction: l.crystalFraction,
            glassContent: l.glassContent
          })),
          coolingRate: particle.coolingRate,
          glassContent: particle.glassContent
        });
      }
    }
    
    res.json({
      diameter: diameter,
      finalResult: particle.getDetailedResults(),
      profileHistory
    });
  } catch (error) {
    console.error('径向剖面计算错误:', error);
    res.status(500).json({ error: '径向剖面计算失败' });
  }
});

initDatabase().then(() => {
  console.log('数据库初始化完成');
  app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  高炉渣余热回收模拟系统`);
    console.log(`  服务器运行在 http://localhost:${PORT}`);
    console.log(`========================================\n`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
  process.exit(1);
});
