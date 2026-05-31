const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'slag_recovery.db');
const db = new sqlite3.Database(dbPath);

function initDatabase() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`
        CREATE TABLE IF NOT EXISTS simulation_params (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slag_temperature REAL NOT NULL,
          air_velocity REAL NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      db.run(`DROP TABLE IF EXISTS heat_recovery_snapshots`, (err) => {
        if (err) {
          console.log('删除旧表失败:', err);
        }
        db.run(`
          CREATE TABLE heat_recovery_snapshots (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slag_temp REAL NOT NULL,
            air_temp_out REAL NOT NULL,
            glass_content REAL NOT NULL,
            recovery_efficiency REAL NOT NULL,
            recovered_energy REAL NOT NULL,
            cooling_rate REAL,
            crystal_growth_time REAL,
            uniformity_index REAL,
            sensible_heat_liquid REAL,
            latent_heat REAL,
            sensible_heat_solid REAL,
            total_available_heat REAL,
            air_heat_capacity REAL,
            particle_distribution TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
          )
        `, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });
  });
}

function saveSimulationParams(slagTemp, airVelocity) {
  return new Promise((resolve, reject) => {
    db.run(
      'INSERT INTO simulation_params (slag_temperature, air_velocity) VALUES (?, ?)',
      [slagTemp, airVelocity],
      function(err) {
        if (err) reject(err);
        else resolve(this.lastID);
      }
    );
  });
}

function saveHeatRecoverySnapshot(data) {
  return new Promise((resolve, reject) => {
    const particleDist = data.particleResults ? JSON.stringify(data.particleResults.slice(0, 10)) : null;
    
    db.run(
      `INSERT INTO heat_recovery_snapshots 
       (slag_temp, air_temp_out, glass_content, recovery_efficiency, recovered_energy,
        cooling_rate, crystal_growth_time, uniformity_index,
        sensible_heat_liquid, latent_heat, sensible_heat_solid, total_available_heat,
        air_heat_capacity, particle_distribution) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.slagTemp, 
        data.airTempOut, 
        data.glassContent, 
        data.recoveryEfficiency, 
        data.recoveredEnergy,
        data.coolingRate || null,
        data.crystalGrowthTime || null,
        data.uniformityIndex || null,
        data.sensibleHeatLiquid || null,
        data.latentHeat || null,
        data.sensibleHeatSolid || null,
        data.totalAvailableHeat || null,
        data.airHeatCapacity || null,
        particleDist
      ],
      function(err) {
        if (err) reject(err);
        else resolve(this.lastID);
      }
    );
  });
}

function getRecentSnapshots(limit = 50) {
  return new Promise((resolve, reject) => {
    db.all(
      'SELECT * FROM heat_recovery_snapshots ORDER BY timestamp DESC LIMIT ?',
      [limit],
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      }
    );
  });
}

function getRecentParams(limit = 20) {
  return new Promise((resolve, reject) => {
    db.all(
      'SELECT * FROM simulation_params ORDER BY created_at DESC LIMIT ?',
      [limit],
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      }
    );
  });
}

module.exports = {
  initDatabase,
  saveSimulationParams,
  saveHeatRecoverySnapshot,
  getRecentSnapshots,
  getRecentParams
};
