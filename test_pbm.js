const {
  PopulationBalanceModel,
  SlagParticle,
  simulatePopulationBalance,
  SLAG_MELT_TEMP,
  SLAG_GLASS_TRANSITION_TEMP,
  CRITICAL_COOLING_RATE,
  NUM_RADIAL_LAYERS
} = require('./populationBalanceModel');

console.log('='.repeat(70));
console.log('粒群平衡模型 - 物理验证测试');
console.log('='.repeat(70));
console.log('');

console.log('--- 测试 1: 单渣粒径向温度梯度验证 ---');
console.log(`径向离散层数: ${NUM_RADIAL_LAYERS}`);
console.log('');

const particle = new SlagParticle(0.003, 1500);
console.log(`渣粒直径: ${(particle.diameter * 1000).toFixed(1)}mm`);
console.log(`渣粒质量: ${(particle.mass * 1000).toFixed(3)}g`);
console.log(`初始温度: ${particle.getAverageTemperature().toFixed(1)}°C`);
console.log('');

const h = particle.calculateHeatTransferCoeff(5);
console.log(`传热系数 h = ${h.toFixed(2)} W/(m²·K)`);
console.log('');

console.log('冷却 2s 后的径向温度分布:');
for (let i = 0; i < 100; i++) {
  particle.updateRadialHeatTransfer(0.02, h, 25);
}
particle.updateGlobalPhaseProperties();

console.log(`  平均温度: ${particle.getAverageTemperature().toFixed(1)}°C`);
console.log(`  核心温度: ${particle.getCoreTemperature().toFixed(1)}°C`);
console.log(`  表面温度: ${particle.getSurfaceTemperature().toFixed(1)}°C`);
console.log(`  温度梯度: ${particle.getTemperatureGradient().toFixed(1)}°C`);
console.log(`  冷却速率: ${particle.coolingRate.toFixed(1)}°C/s`);
console.log('');

console.log('  径向温度剖面 (半径 → 温度):');
particle.radialLayers.forEach((layer, idx) => {
  const rMm = (layer.rMid * 1000).toFixed(2);
  console.log(`    层${idx}: r=${rMm}mm → T=${layer.temperature.toFixed(1)}°C, 玻璃相=${layer.glassContent.toFixed(1)}%`);
});

const hasGradient = particle.getTemperatureGradient() > 10;
console.log('');
console.log(`✓ 径向温度梯度存在: ${hasGradient ? '是' : '否'}`);
console.log(`✓ 核心温度 > 表面温度: ${particle.getCoreTemperature() > particle.getSurfaceTemperature() ? '是' : '否'}`);

console.log('');
console.log('--- 测试 2: 粒径分布与冷却速率相关性验证 ---');
console.log('');

const pbm = new PopulationBalanceModel();
const particles = pbm.generateParticleDistribution(15, 0.0005, 0.005);

console.log(`生成 ${particles.length} 个渣粒`);
console.log(`直径范围: ${(Math.min(...particles.map(p => p.diameter)) * 1000).toFixed(2)} - ${(Math.max(...particles.map(p => p.diameter)) * 1000).toFixed(2)} mm`);
console.log('');

console.log('各粒径冷却速率验证 (风速 5m/s):');
console.log('  直径(mm) | 体积占比 | 冷却速率(°C/s) | 玻璃体含量(%)');
console.log('  ' + '-'.repeat(65));

pbm.initializeParticles(1500);
for (let i = 0; i < 500; i++) {
  pbm.simulateStep(5, 0.01);
}

pbm.particles.sort((a, b) => a.diameter - b.diameter);
pbm.particles.forEach(p => {
  p.particle.updateGlobalPhaseProperties();
  const diamMm = (p.diameter * 1000).toFixed(2);
  const volPct = (p.volumeFraction * 100).toFixed(1);
  const coolRate = p.particle.coolingRate.toFixed(1);
  const glass = p.particle.glassContent.toFixed(1);
  console.log(`  ${diamMm.padStart(8)} | ${volPct.padStart(6)}% | ${coolRate.padStart(12)} | ${glass.padStart(13)}`);
});

const smallParticles = pbm.particles.filter(p => p.diameter < 0.002);
const largeParticles = pbm.particles.filter(p => p.diameter > 0.0035);

const avgSmallCoolRate = smallParticles.reduce((s, p) => s + p.particle.coolingRate, 0) / smallParticles.length;
const avgLargeCoolRate = largeParticles.reduce((s, p) => s + p.particle.coolingRate, 0) / largeParticles.length;
const avgSmallGlass = smallParticles.reduce((s, p) => s + p.particle.glassContent, 0) / smallParticles.length;
const avgLargeGlass = largeParticles.reduce((s, p) => s + p.particle.glassContent, 0) / largeParticles.length;

console.log('');
console.log(`  小颗粒平均冷却速率: ${avgSmallCoolRate.toFixed(1)}°C/s, 玻璃体: ${avgSmallGlass.toFixed(1)}%`);
console.log(`  大颗粒平均冷却速率: ${avgLargeCoolRate.toFixed(1)}°C/s, 玻璃体: ${avgLargeGlass.toFixed(1)}%`);
console.log('');
console.log(`✓ 小颗粒冷却速率 > 大颗粒: ${avgSmallCoolRate > avgLargeCoolRate ? '是' : '否'}`);
console.log(`✓ 小颗粒玻璃体 > 大颗粒: ${avgSmallGlass > avgLargeGlass ? '是' : '否'}`);

console.log('');
console.log('--- 测试 3: 粒群系统热平衡验证 ---');
console.log('');

const result = simulatePopulationBalance(1500, 5, 20, 30);

console.log(`系统综合结果:`);
console.log(`  渣粒最终温度: ${result.slagTemp.toFixed(1)}°C`);
console.log(`  出口风温: ${result.airTempOut.toFixed(1)}°C`);
console.log(`  平均冷却速率: ${result.coolingRate.toFixed(1)}°C/s`);
console.log(`  平均玻璃体含量: ${result.glassContent.toFixed(1)}%`);
console.log(`  余热回收效率: ${result.recoveryEfficiency.toFixed(1)}%`);
console.log(`  回收能量: ${result.recoveredEnergy.toFixed(3)}kJ`);
console.log(`  均匀性指数: ${result.uniformityIndex.toFixed(1)}%`);
console.log('');

console.log(`详细热平衡:`);
console.log(`  液相显热: ${result.sensibleHeatLiquid.toFixed(3)}kJ`);
console.log(`  相变潜热: ${result.latentHeat.toFixed(3)}kJ`);
console.log(`  固相显热: ${result.sensibleHeatSolid.toFixed(3)}kJ`);
console.log(`  总可用热量: ${result.totalAvailableHeat.toFixed(3)}kJ`);
console.log('');

const heatSum = result.sensibleHeatLiquid + result.latentHeat + result.sensibleHeatSolid;
const heatMatch = Math.abs(heatSum - result.totalAvailableHeat) < 0.01;
console.log(`✓ 热量分项求和 = 总热量: ${heatMatch ? '是' : '否'}`);
console.log(`✓ 回收效率在 0-95% 范围内: ${result.recoveryEfficiency > 0 && result.recoveryEfficiency <= 95 ? '是' : '否'}`);
console.log(`✓ 玻璃体含量在 2-98% 范围内: ${result.glassContent >= 2 && result.glassContent <= 98 ? '是' : '否'}`);
console.log(`✓ 出口风温 > 进口风温 (25°C): ${result.airTempOut > 25 ? '是' : '否'}`);

console.log('');
console.log('--- 测试 4: 风速影响验证 ---');
console.log('');

console.log('不同风速下的性能对比:');
console.log('  风速(m/s) | 冷却速率 | 玻璃体(%) | 效率(%) | 回收能量(kJ)');
console.log('  ' + '-'.repeat(65));

const windSpeeds = [1, 3, 5, 8, 12];
const windResults = [];

for (const v of windSpeeds) {
  const r = simulatePopulationBalance(1500, v, 15, 30);
  windResults.push({ windSpeed: v, ...r });
  console.log(`  ${String(v).padStart(8)} | ${r.coolingRate.toFixed(1).padStart(8)} | ${r.glassContent.toFixed(1).padStart(9)} | ${r.recoveryEfficiency.toFixed(1).padStart(7)} | ${r.recoveredEnergy.toFixed(3).padStart(12)}`);
}

let coolingMonotonic = true;
let efficiencyMonotonic = true;
let glassMonotonic = true;

for (let i = 1; i < windResults.length; i++) {
  if (windResults[i].coolingRate < windResults[i-1].coolingRate) coolingMonotonic = false;
  if (windResults[i].recoveryEfficiency < windResults[i-1].recoveryEfficiency - 1) efficiencyMonotonic = false;
  if (windResults[i].glassContent < windResults[i-1].glassContent) glassMonotonic = false;
}

console.log('');
console.log(`✓ 冷却速率随风速单调增加: ${coolingMonotonic ? '是' : '否'}`);
console.log(`✓ 回收效率随风速单调增加: ${efficiencyMonotonic ? '是' : '否'}`);
console.log(`✓ 玻璃体含量随风速单调增加: ${glassMonotonic ? '是' : '否'}`);

console.log('');
console.log('='.repeat(70));
console.log('物理验证完成');
console.log('='.repeat(70));
