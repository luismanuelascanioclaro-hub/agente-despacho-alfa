// db.js - Layer for Hybrid Persistence (Firebase + Local Storage Offline-First)

const DB = {
  db: null,
  isOfflineMode: true,
  cache: {
    users: [
      { id: 'admin_static', documento: 'admin', nombre: 'Administrador Principal', rol: 'admin', password: 'admin' },
      { id: 'super_static', documento: 'superadmin', nombre: 'Super Administrador', rol: 'admin', password: 'YWxmYTIwMjQ=' }
    ],
    vehiculos: [],
    propietarios: [],
    conductores: [],
    docs: [],
    planillas: [],
    recaudos: [],
    transacciones: [],
    transacciones_recaudo: [],
    multas: [],
    creditos: [],
    ahorros: [],
    fin_de_semana_slots: [],
    fin_de_semana_llegadas: [],
    documentos_generados: [],
    doc_consecutivos: [],
    despachos: []
  },
  isSynced: false,
  _listeners: [],

  festivos: [
    "2026-01-01", "2026-01-12", "2026-03-23", "2026-04-02", "2026-04-03",
    "2026-05-01", "2026-05-18", "2026-06-08", "2026-06-15", "2026-02-29",
    "2026-06-29", "2026-07-20", "2026-08-07", "2026-08-17", "2026-10-12",
    "2026-11-02", "2026-11-16", "2026-12-08", "2026-12-25"
  ],

  _dedupeVehiculos(list) {
    const seen = new Set();
    const out = [];
    (list || []).forEach(v => {
      if (!v || !v.numInterno) return;
      const k = String(v.numInterno).trim();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(v);
    });
    return out.sort((a, b) => parseInt(a.numInterno, 10) - parseInt(b.numInterno, 10));
  },

  saveLocalCache() {
    try {
      localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache));
    } catch (e) {}
  },

  _mergeFleetFromSeeder() {
    if (typeof SEEDER_DATA === 'undefined') return;
    if (Array.isArray(SEEDER_DATA.vehiculos)) {
      const byInterno = new Map();
      (this.cache.vehiculos || []).forEach(v => {
        if (v && v.numInterno) byInterno.set(String(v.numInterno), v);
      });
      SEEDER_DATA.vehiculos.forEach(sv => {
        const key = String(sv.numInterno);
        const existing = byInterno.get(key);
        if (!existing) {
          byInterno.set(key, Object.assign({}, sv));
        } else {
          const merged = Object.assign({}, sv);
          Object.keys(existing).forEach(k => {
            const val = existing[k];
            if (val !== undefined && val !== null && val !== '' && val !== '---' && !String(val).startsWith('TAG-') && val !== 'SIN CONDUCTOR ASIGNADO') {
              merged[k] = val;
            }
          });
          if (existing.activo === false) merged.activo = false;
          // Sync alias fields
          merged.propietarioNombre = merged.propietarioNombre || merged.propietario || sv.propietarioNombre || '';
          merged.propietario = merged.propietarioNombre;
          merged.propietarioCedula = merged.propietarioCedula || merged.cedulaPropietario || sv.propietarioCedula || '';
          merged.cedulaPropietario = merged.propietarioCedula;
          merged.conductorNombre = merged.conductorNombre || (merged.conductor !== 'SIN CONDUCTOR ASIGNADO' ? merged.conductor : '') || sv.conductorNombre || '';
          merged.conductor = merged.conductorNombre || 'SIN CONDUCTOR ASIGNADO';
          merged.conductorCedula = merged.conductorCedula || merged.cedulaConductor || sv.conductorCedula || '';
          merged.cedulaConductor = merged.conductorCedula;
          byInterno.set(key, merged);
        }
      });
      this.cache.vehiculos = Array.from(byInterno.values()).sort((a, b) => parseInt(a.numInterno, 10) - parseInt(b.numInterno, 10));
    }
    if (Array.isArray(SEEDER_DATA.conductores)) {
      const byNum = new Map();
      (this.cache.conductores || []).forEach(c => {
        if (c && (c.numInterno || c.id)) byNum.set(String(c.numInterno || c.id), c);
      });
      SEEDER_DATA.conductores.forEach(sc => {
        const key = String(sc.numInterno || sc.id);
        byNum.set(key, Object.assign({}, byNum.get(key) || {}, sc));
      });
      this.cache.conductores = Array.from(byNum.values());
    }
    if (Array.isArray(SEEDER_DATA.propietarios)) {
      const byId = new Map();
      (this.cache.propietarios || []).forEach(p => {
        if (p && (p.numInterno || p.id)) byId.set(String(p.numInterno || p.id), p);
      });
      SEEDER_DATA.propietarios.forEach(sp => {
        const key = String(sp.numInterno || sp.id);
        byId.set(key, Object.assign({}, byId.get(key) || {}, sp));
      });
      this.cache.propietarios = Array.from(byId.values());
    }
  },

  _hydrateRecaudosFromLocalStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const mapRec = new Map();
      (this.cache.recaudos || []).forEach(r => { if (r && r.id) mapRec.set(r.id, r); });
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('ALFA_RECAUDO_')) {
          try {
            const parsed = JSON.parse(localStorage.getItem(k));
            if (parsed && parsed.numInterno !== undefined) {
              parsed.id = parsed.id || k;
              mapRec.set(parsed.id, parsed);
            }
          } catch (e) {}
        }
      }
      this.cache.recaudos = Array.from(mapRec.values());
      const histRaw = localStorage.getItem('ALFA_HISTORIAL_RECAUDOS');
      if (histRaw) {
        const hist = JSON.parse(histRaw);
        if (Array.isArray(hist) && hist.length > 0) {
          this.cache.transacciones_recaudo = hist;
        }
      }
    } catch (e) {}
  },

  init(onComplete) {
    console.log("[DB] Initializing Hybrid Local-First DB...");

    const localData = localStorage.getItem('alfa_local_cache');
    if (localData) {
       try {
          const parsed = JSON.parse(localData);
          Object.keys(this.cache).forEach(k => {
             if (parsed[k]) {
                if (k === 'users') {
                   const statics = [
                      { id: 'admin_static', documento: 'admin', nombre: 'Administrador Principal', rol: 'admin', password: 'admin' },
                      { id: 'super_static', documento: 'superadmin', nombre: 'Super Administrador', rol: 'admin', password: 'YWxmYTIwMjQ=' }
                   ];
                   this.cache[k] = [...statics, ...parsed[k].filter(u => u.documento !== 'admin' && u.documento !== 'superadmin')];
                } else {
                   this.cache[k] = parsed[k];
                }
             }
          });
          console.log("[DB] Loaded local backup cache from LocalStorage.");
       } catch (err) {
          console.warn("[DB] Failed to load local cache backup:", err);
       }
    }

    this._mergeFleetFromSeeder();
    this._hydrateRecaudosFromLocalStorage();
    try { localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache)); } catch (e) {}

    if (this.isOfflineMode) {
       console.log("[DB] Operating in LOCAL-ONLY mode.");
       this.isSynced = true;
       setTimeout(() => { if (onComplete) onComplete(); }, 100);
       return;
    }

    let _called = false;
    const done = () => {
      if (_called) return;
      _called = true;
      if (onComplete) onComplete();
    };

    const safetyTimeout = setTimeout(() => {
      console.warn("[DB] Connection timeout: Switching to offline local cache");
      this.isOfflineMode = true;
      this.isSynced = true;
      done();
    }, 3000);

    try {
      const firebaseConfig = {
        apiKey: "AIzaSyDj3OT3XDPT8Qgyl4_LNoE1I_g0_iNfhhw",
        authDomain: "alfa-transportes-2668b.firebaseapp.com",
        projectId: "alfa-transportes-2668b",
        storageBucket: "alfa-transportes-2668b.firebasestorage.app",
        messagingSenderId: "120364604428",
        appId: "1:120364604428:web:a603e1f789e1c2c4102229"
      };

      if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
      this.db = firebase.firestore();

      const collections = ['users', 'vehiculos', 'propietarios', 'conductores',
                           'docs', 'planillas', 'transacciones', 'multas', 'creditos', 'ahorros',
                           'fin_de_semana_slots', 'fin_de_semana_llegadas', 'documentos_generados', 
                           'doc_consecutivos', 'despachos'];
      let respondedCount = 0;
      const totalToWait = collections.length;

      collections.forEach(col => {
        let hasRespondedOnce = false;
        this.db.collection(col).onSnapshot(
          { includeMetadataChanges: false },
          (snap) => {
            const remoteData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            if (col === 'users') {
              const statics = [
                { id: 'admin_static', documento: 'admin', nombre: 'Administrador Principal', rol: 'admin', password: 'admin' },
                { id: 'super_static', documento: 'superadmin', nombre: 'Super Administrador', rol: 'admin', password: 'YWxmYTIwMjQ=' }
              ];
              this.cache[col] = [...statics, ...remoteData.filter(u => u.documento !== 'admin' && u.documento !== 'superadmin')];
            } else {
              this.cache[col] = remoteData;
            }
            
            // Backup cache to localStorage
            localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache));
            
            this.isSynced = true;
            this._notifyListeners();
            
            if (!hasRespondedOnce) {
              hasRespondedOnce = true;
              respondedCount++;
              if (respondedCount >= totalToWait) {
                clearTimeout(safetyTimeout);
                done();
              }
            }
          },
          (err) => {
            console.warn(`[DB] Snapshot error on '${col}':`, err.code);
            if (!hasRespondedOnce) {
              hasRespondedOnce = true;
              respondedCount++;
              if (respondedCount >= totalToWait) {
                clearTimeout(safetyTimeout);
                done();
              }
            }
          }
        );
      });

    } catch (e) {
      console.error("[DB] Init Error", e);
      done();
    }
  },

  onDataChange(cb) { this._listeners.push(cb); },
  _notifyListeners() { this._listeners.forEach(cb => cb()); },

  
  async set(col, id, data) {
     const list = this.cache[col] || [];
     const existingIdx = list.findIndex(item => item.id === id);
     const updatedItem = { id, ...data };
     if (existingIdx !== -1) {
        list[existingIdx] = { ...list[existingIdx], ...data };
     } else {
        list.push(updatedItem);
     }
     this.cache[col] = list;
     try {
        localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache));
     } catch (e) {}
     this._notifyListeners();

     if (this.db && !this.isOfflineMode) {
        try {
           await this.db.collection(col).doc(id).set(data, {merge: true});
        } catch (err) {
           console.warn("[DB] Firebase set fallback to local:", err);
        }
     }
  },

  async add(col, data) {
     const list = this.cache[col] || [];
     const generatedId = `${col}_${Math.random().toString(36).substr(2, 9)}`;
     const newItem = { id: generatedId, ...data };
     list.push(newItem);
     this.cache[col] = list;
     try {
        localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache));
     } catch (e) {}
     this._notifyListeners();

     if (this.db && !this.isOfflineMode) {
        try {
           await this.db.collection(col).add(data);
        } catch (err) {
           console.warn("[DB] Firebase add fallback to local:", err);
        }
     }
     return { id: generatedId };
  },

  async delete(col, id) {
     const list = this.cache[col] || [];
     this.cache[col] = list.filter(item => item.id !== id);
     try {
        localStorage.setItem('alfa_local_cache', JSON.stringify(this.cache));
     } catch (e) {}
     this._notifyListeners();

     if (this.db && !this.isOfflineMode) {
        try {
           await this.db.collection(col).doc(id).delete();
        } catch (err) {
           console.warn("[DB] Firebase delete fallback to local:", err);
        }
     }
  },

  setSession(user) { 
    try {
      sessionStorage.setItem('alfa_session', JSON.stringify(user)); 
      localStorage.setItem('alfa_session', JSON.stringify(user)); 
    } catch(e) {}
  },
  getSession() { 
    try {
      const s = sessionStorage.getItem('alfa_session') || localStorage.getItem('alfa_session');
      return s ? JSON.parse(s) : { id: 'local_admin', documento: 'admin', numInterno: '601', nombre: 'Administrador Local', rol: 'admin' };
    } catch(e) { 
      return { id: 'local_admin', documento: 'admin', numInterno: '601', nombre: 'Administrador Local', rol: 'admin' }; 
    }
  },
  logout() { sessionStorage.removeItem('alfa_session'); window.location.href = 'index.html'; },

  getFuzzyKey(obj, keys) {
    if (!obj) return '---';
    const objKeys = Object.keys(obj);
    for (let k of keys) {
      const found = objKeys.find(ok => ok.toLowerCase().includes(k.toLowerCase()));
      if (found) return obj[found];
    }
    return '---';
  }
};