const { calculateGlassContent, simulateHeatTransfer, CRITICAL_COOLING_RATE, AIR_INLET_TEMP } = require('./heatTransferModel');
const http = require('http');

const testResults = {
  passed: 0,
  failed: 0,
  assertions: [],
  failedCases: []
};

function assert(condition, testName, details = '') {
  testResults.assertions.push({
    name: testName,
    passed: condition,
    details: details
  });
  
  if (condition) {
    testResults.passed++;
    console.log(`✓ PASS: ${testName}`);
  } else {
    testResults.failed++;
    testResults.failedCases.push({
      name: testName,
      details: details
    });
    console.log(`✗ FAIL: ${testName}`);
    if (details) console.log(`   Details: ${details}`);
  }
}

console.log('='.repeat(70));
console.log('高炉渣余热回收模拟系统 - 验证测试');
console.log('='.repeat(70));
console.log('');

console.log('--- 测试 1: 冷却速率 vs 玻璃体含量 ---');
console.log(`临界冷却速率: ${CRITICAL_COOLING_RATE}°C/s`);
console.log('');

const coolingRates = [10, 20, 50, 80, 90, 95, 99, 100, 101, 110, 150, 200, 500, 1000];
const glassContents = [];

coolingRates.forEach(rate => {
  const gc = calculateGlassContent(rate, 0);
  glassContents.push({ rate, gc });
  console.log(`  冷却速率: ${rate}°C/s → 玻璃体含量: ${gc.toFixed(2)}%`);
});

console.log('');
console.log('测试断言:');

const belowCritical = glassContents.filter(g => g.rate < CRITICAL_COOLING_RATE);
const aboveCritical = glassContents.filter(g => g.rate >= CRITICAL_COOLING_RATE);

const avgBelowCritical = belowCritical.reduce((sum, g) => sum + g.gc, 0) / belowCritical.length;
const avgAboveCritical = aboveCritical.reduce((sum, g) => sum + g.gc, 0) / aboveCritical.length;

assert(
  avgBelowCritical < 50,
  '低于临界冷却速率时玻璃体含量应低于50%（大量结晶）',
  `实际平均值: ${avgBelowCritical.toFixed(2)}%`
);

assert(
  avgAboveCritical > 80,
  '高于临界冷却速率时玻璃体含量应高于80%（玻璃化）',
  `实际平均值: ${avgAboveCritical.toFixed(2)}%`
);

const gcAt90 = glassContents.find(g => g.rate === 90)?.gc || 0;
const gcAt99 = glassContents.find(g => g.rate === 99)?.gc || 0;
const stepChangeNearCritical = gcAt99 - gcAt90;

assert(
  stepChangeNearCritical > 30,
  '临界冷却速率附近应有明显阶跃（>30%变化）',
  `90→99°C/s变化: ${stepChangeNearCritical.toFixed(2)}%`
);

let isMonotonicIncreasing = true;
for (let i = 1; i < glassContents.length; i++) {
  if (glassContents[i].gc < glassContents[i-1].gc) {
    isMonotonicIncreasing = false;
    break;
  }
}

assert(
  isMonotonicIncreasing,
  '玻璃体含量应随冷却速率单调增加',
  '检测到冷却速率增加时玻璃体含量反而下降'
);

const minGC = Math.min(...glassContents.map(g => g.gc));
assert(
  minGC >= 2,
  '玻璃体含量最小值应≥2%',
  `最小值: ${minGC.toFixed(2)}%`
);

const maxGC = Math.max(...glassContents.map(g => g.gc));
assert(
  maxGC <= 95,
  '玻璃体含量最大值应≤95%',
  `最大值: ${maxGC.toFixed(2)}%`
);

console.log('');
console.log('--- 测试 2: 风速 vs 热回收效率 ---');
console.log('');

const windSpeeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const efficiencyResults = [];
const initialSlagTemp = 1500;

windSpeeds.forEach(speed => {
  const result = simulateHeatTransfer(initialSlagTemp, speed, 0.1, 10);
  efficiencyResults.push({
    speed,
    efficiency: result.recoveryEfficiency,
    airTempOut: result.airTempOut,
    recoveredEnergy: result.recoveredEnergy
  });
  console.log(`  风速: ${speed}m/s → 效率: ${result.recoveryEfficiency.toFixed(2)}%, 出口风温: ${result.airTempOut.toFixed(1)}°C, 回收能量: ${result.recoveredEnergy.toFixed(3)}kJ`);
});

console.log('');
console.log('测试断言:');

let efficiencyMonotonic = true;
for (let i = 1; i < efficiencyResults.length; i++) {
  if (efficiencyResults[i].efficiency < efficiencyResults[i-1].efficiency - 0.1) {
    efficiencyMonotonic = false;
    console.log(`    异常点: ${efficiencyResults[i-1].speed}→${efficiencyResults[i].speed}m/s, 效率: ${efficiencyResults[i-1].efficiency.toFixed(2)}→${efficiencyResults[i].efficiency.toFixed(2)}%`);
  }
}

assert(
  efficiencyMonotonic,
  '热回收效率应随风速增加而单调增加（允许微小波动<0.1%）',
  '检测到风速增加时效率明显下降'
);

const minEfficiency = Math.min(...efficiencyResults.map(r => r.efficiency));
const maxEfficiency = Math.max(...efficiencyResults.map(r => r.efficiency));

assert(
  minEfficiency > 0,
  '最小热回收效率应>0%',
  `最小值: ${minEfficiency.toFixed(2)}%`
);

assert(
  maxEfficiency <= 95,
  '最大热回收效率应≤95%',
  `最大值: ${maxEfficiency.toFixed(2)}%`
);

assert(
  maxEfficiency > minEfficiency,
  '最大效率应大于最小效率',
  `最大: ${maxEfficiency.toFixed(2)}%, 最小: ${minEfficiency.toFixed(2)}%`
);

const lowWindEfficiency = efficiencyResults.find(r => r.speed === 1)?.efficiency || 0;
const highWindEfficiency = efficiencyResults.find(r => r.speed === 10)?.efficiency || 0;

assert(
  highWindEfficiency > lowWindEfficiency + 3,
  '10m/s风速效率应比1m/s时显著更高（>3%）',
  `1m/s: ${lowWindEfficiency.toFixed(2)}%, 10m/s: ${highWindEfficiency.toFixed(2)}%, 差值: ${(highWindEfficiency - lowWindEfficiency).toFixed(2)}%`
);

console.log('');
console.log('--- 测试 3: 后端热回收数据完整性 ---');
console.log('');

async function testBackendAPI() {
  console.log('测试后端API...');
  
  const apiTests = [
    {
      name: '/api/calculate 返回出口空气温度',
      url: '/api/calculate',
      method: 'POST',
      body: { slagTemperature: 1500, airVelocity: 5 },
      check: (data) => 'airTempOut' in data && data.airTempOut > AIR_INLET_TEMP
    },
    {
      name: '/api/calculate 返回收回能量',
      url: '/api/calculate',
      method: 'POST',
      body: { slagTemperature: 1500, airVelocity: 5 },
      check: (data) => 'recoveredEnergy' in data && data.recoveredEnergy > 0
    },
    {
      name: '/api/calculate 返回冷却速率',
      url: '/api/calculate',
      method: 'POST',
      body: { slagTemperature: 1500, airVelocity: 5 },
      check: (data) => 'coolingRate' in data && data.coolingRate > 0
    },
    {
      name: '/api/calculate 返回热量核算数据',
      url: '/api/calculate',
      method: 'POST',
      body: { slagTemperature: 1500, airVelocity: 5 },
      check: (data) => 'totalAvailableHeat' in data && 'latentHeat' in data
    },
    {
      name: '/api/snapshots 返回历史数据',
      url: '/api/snapshots?limit=5',
      method: 'GET',
      check: (data) => Array.isArray(data)
    },
    {
      name: '/api/snapshots 条目包含出口风温',
      url: '/api/snapshots?limit=5',
      method: 'GET',
      check: (data) => data.length === 0 || 'air_temp_out' in data[0]
    },
    {
      name: '/api/snapshots 条目包含回收能量',
      url: '/api/snapshots?limit=5',
      method: 'GET',
      check: (data) => data.length === 0 || 'recovered_energy' in data[0]
    },
    {
      name: '/api/snapshots 条目包含时间戳',
      url: '/api/snapshots?limit=5',
      method: 'GET',
      check: (data) => data.length === 0 || 'timestamp' in data[0]
    }
  ];

  for (const test of apiTests) {
    try {
      const result = await makeRequest(test.url, test.method, test.body);
      const passed = test.check(result);
      assert(passed, test.name, passed ? '' : '数据字段缺失或值不正确');
    } catch (error) {
      assert(false, test.name, `请求失败: ${error.message}`);
    }
  }

  console.log('');
  console.log('测试多风速时间序列数据...');
  
  const timeSeriesData = [];
  for (let i = 1; i <= 10; i += 2) {
    const result = await makeRequest('/api/calculate', 'POST', { 
      slagTemperature: 1500, 
      airVelocity: i 
    });
    timeSeriesData.push({
      windSpeed: i,
      airTempOut: result.airTempOut,
      recoveredEnergy: result.recoveredEnergy,
      efficiency: result.recoveryEfficiency
    });
  }

  const hasValidTimeSeries = timeSeriesData.every(d => 
    d.airTempOut > AIR_INLET_TEMP && 
    d.recoveredEnergy > 0 &&
    d.efficiency > 0
  );

  assert(
    hasValidTimeSeries,
    '多风速序列数据应包含有效出口温度和回收能量',
    '部分数据点缺少有效值'
  );

  if (hasValidTimeSeries) {
    console.log('  时间序列数据（风速→出口风温→回收能量→效率）:');
    timeSeriesData.forEach(d => {
      console.log(`    ${d.windSpeed}m/s → ${d.airTempOut.toFixed(1)}°C → ${d.recoveredEnergy.toFixed(3)}kJ → ${d.efficiency.toFixed(1)}%`);
    });
  }

  console.log('');
  console.log('='.repeat(70));
  printSummary();
}

function makeRequest(path, method, body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    
    if (body) {
      req.write(JSON.stringify(body));
    }
    
    req.end();
  });
}

function printSummary() {
  console.log('');
  console.log('测试总结');
  console.log('='.repeat(70));
  console.log(`总断言数: ${testResults.assertions.length}`);
  console.log(`通过: ${testResults.passed}`);
  console.log(`失败: ${testResults.failed}`);
  console.log(`通过率: ${((testResults.passed / testResults.assertions.length) * 100).toFixed(1)}%`);
  console.log('');

  if (testResults.failedCases.length > 0) {
    console.log('失败用例明细:');
    console.log('-'.repeat(70));
    testResults.failedCases.forEach((c, i) => {
      console.log(`${i + 1}. ${c.name}`);
      if (c.details) console.log(`   ${c.details}`);
    });
    console.log('');
  }

  console.log('所有断言明细:');
  console.log('-'.repeat(70));
  testResults.assertions.forEach((a, i) => {
    const status = a.passed ? '✓' : '✗';
    console.log(`${status} ${i + 1}. ${a.name}`);
  });
  console.log('');
}

testBackendAPI().catch(err => {
  console.error('后端测试失败:', err);
  printSummary();
});
