// Horarios Maestros Oficiales y Parámetros de Rutas - Alfa Transportes S.A. (Ocaña)

window.ALFA_ROUTES_CONFIG = {
  DIRECTOS: [
    {
      id: "DIRECTO UFPS",
      code: "11",
      name: "DIRECTO UFPS",
      duration: 57,
      color: "#10b981",
      defaultActive: true,
      freqDesc: "Cada 4 min (05:12 - 18:52)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Parque / Centro", offset: 15 },
        { label: "Campus UFPS", offset: 32 },
        { label: "Retorno Terminal", offset: 57 }
      ]
    },
    {
      id: "ERMITA",
      code: "13",
      name: "ERMITA",
      duration: 73,
      color: "#f97316",
      defaultActive: true,
      freqDesc: "Cada 16 min (05:30 - 17:46)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / Mercado", offset: 18 },
        { label: "Sector La Ermita", offset: 42 },
        { label: "Retorno Terminal", offset: 73 }
      ]
    },
    {
      id: "NUEVA ESPAÑA",
      code: "17",
      name: "NUEVA ESPAÑA",
      duration: 68,
      color: "#06b6d4",
      defaultActive: true,
      freqDesc: "Cada 10 min pico / 20 min valle (05:14 - 17:34)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / San Francisco", offset: 18 },
        { label: "Barrio Nueva España", offset: 38 },
        { label: "Retorno Terminal", offset: 68 }
      ]
    },
    {
      id: "HATILLO",
      code: "19",
      name: "HATILLO",
      duration: 95,
      color: "#3b82f6",
      defaultActive: true,
      freqDesc: "Cada 25 min (05:20 - 11:35 y 12:50 - 17:00)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / Mercado", offset: 22 },
        { label: "Sector El Hatillo", offset: 52 },
        { label: "Retorno Terminal", offset: 95 }
      ]
    },
    {
      id: "CIRCUNVALAR UFPS",
      code: "16",
      name: "CIRCUNVALAR UFPS",
      duration: 45,
      color: "#f59e0b",
      defaultActive: true,
      freqDesc: "Cada 10 min en 7 franjas pico (05:33 - 17:38)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Av. Circunvalar", offset: 14 },
        { label: "UFPS", offset: 26 },
        { label: "Retorno Terminal", offset: 45 }
      ]
    },
    {
      id: "450_LAGOS",
      code: "15",
      name: "450_LAGOS (Inactiva)",
      duration: 75,
      color: "#ef4444",
      defaultActive: false, // Retirada por directriz vigente (450 años)
      freqDesc: "Opcional / Retirada del plan de 44 carros",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro", offset: 20 },
        { label: "450 Años / Lagos", offset: 44 },
        { label: "Retorno Terminal", offset: 75 }
      ]
    }
  ],
  AGUAS_CLARAS: [
    {
      id: "JUAN XXIII",
      code: "18",
      name: "JUAN XXIII",
      duration: 75,
      color: "#dc2626",
      defaultActive: true,
      freqDesc: "Cada 6 min pico / 8 min valle (05:12 - 19:36)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / Mercado", offset: 20 },
        { label: "Barrio Juan XXIII", offset: 42 },
        { label: "Retorno Terminal", offset: 75 }
      ]
    },
    {
      id: "AGUAS CLARAS",
      code: "10",
      name: "AGUAS CLARAS (+ Dúo Llano)",
      duration: 107,
      duoOffset: 102,
      duoRoute: "LLANO",
      color: "#0284c7",
      defaultActive: true,
      freqDesc: "Cada 12 min (05:22 - 16:58) -> Engancha LLANO +102m",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Vía Aguas Claras", offset: 28 },
        { label: "Retorno Aguas Claras", offset: 55 },
        { label: "Empalme Ruta LLANO", offset: 102 }
      ]
    },
    {
      id: "LLANO",
      code: "14",
      name: "LLANO",
      duration: 56,
      color: "#9333ea",
      defaultActive: true,
      freqDesc: "05:28 - 06:52 c/12m + Enganches de Aguas Claras hasta 18:40",
      checkpoints: [
        { label: "Salida hacia El Llano", offset: 0 },
        { label: "Sector El Llano", offset: 26 },
        { label: "Retorno Terminal", offset: 56 }
      ]
    },
    {
      id: "NUEVA ESPAÑA",
      code: "17",
      name: "NUEVA ESPAÑA",
      duration: 68,
      color: "#06b6d4",
      defaultActive: true,
      freqDesc: "Cada 10 min pico / 20 min valle (05:14 - 17:34)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / San Francisco", offset: 18 },
        { label: "Barrio Nueva España", offset: 38 },
        { label: "Retorno Terminal", offset: 68 }
      ]
    },
    {
      id: "HATILLO",
      code: "19",
      name: "HATILLO",
      duration: 95,
      color: "#3b82f6",
      defaultActive: true,
      freqDesc: "Cada 25 min (05:20 - 11:35 y 12:50 - 17:00)",
      checkpoints: [
        { label: "Salida Terminal", offset: 0 },
        { label: "Centro / Mercado", offset: 22 },
        { label: "Sector El Hatillo", offset: 52 },
        { label: "Retorno Terminal", offset: 95 }
      ]
    }
  ]
};

// Tarjetas Maestras Oficiales Validadas para 44 Vehículos - DIRECTOS L-V (Sin 450_LAGOS, 346 viajes, 0 solapamientos)
window.MASTER_DIRECTOS_LV_44 = {
  "D1": [["DIRECTO UFPS","05:12"],["DIRECTO UFPS","06:56"],["DIRECTO UFPS","08:32"],["DIRECTO UFPS","10:08"],["ERMITA","11:38"],["NUEVA ESPAÑA","13:34"],["DIRECTO UFPS","15:28"],["CIRCUNVALAR UFPS","17:18"]],
  "D2": [["NUEVA ESPAÑA","05:14"],["ERMITA","07:06"],["DIRECTO UFPS","09:00"],["DIRECTO UFPS","10:32"],["DIRECTO UFPS","12:04"],["DIRECTO UFPS","13:48"],["DIRECTO UFPS","15:32"],["NUEVA ESPAÑA","17:24"]],
  "D3": [["DIRECTO UFPS","05:16"],["HATILLO","07:00"],["ERMITA","09:14"],["DIRECTO UFPS","11:08"],["DIRECTO UFPS","12:52"],["NUEVA ESPAÑA","14:24"],["DIRECTO UFPS","16:08"],["ERMITA","17:46"]],
  "D4": [["HATILLO","05:20"],["DIRECTO UFPS","07:36"],["NUEVA ESPAÑA","09:14"],["DIRECTO UFPS","11:00"],["DIRECTO UFPS","12:40"],["ERMITA","14:18"],["DIRECTO UFPS","16:04"],["CIRCUNVALAR UFPS","17:38"]],
  "D5": [["DIRECTO UFPS","05:20"],["DIRECTO UFPS","07:00"],["DIRECTO UFPS","08:36"],["DIRECTO UFPS","10:12"],["NUEVA ESPAÑA","11:44"],["DIRECTO UFPS","13:40"],["HATILLO","15:20"],["ERMITA","17:14"]],
  "D6": [["NUEVA ESPAÑA","05:24"],["DIRECTO UFPS","07:16"],["DIRECTO UFPS","08:48"],["ERMITA","10:18"],["DIRECTO UFPS","12:08"],["DIRECTO UFPS","13:52"],["DIRECTO UFPS","15:36"],["CIRCUNVALAR UFPS","17:28"]],
  "D7": [["DIRECTO UFPS","05:24"],["NUEVA ESPAÑA","07:04"],["DIRECTO UFPS","08:44"],["DIRECTO UFPS","10:16"],["DIRECTO UFPS","11:48"],["CIRCUNVALAR UFPS","13:38"],["ERMITA","15:06"],["HATILLO","17:00"]],
  "D8": [["DIRECTO UFPS","05:28"],["DIRECTO UFPS","07:08"],["ERMITA","08:42"],["DIRECTO UFPS","10:28"],["DIRECTO UFPS","12:00"],["NUEVA ESPAÑA","13:44"],["DIRECTO UFPS","15:40"],["ERMITA","17:30"]],
  "D9": [["ERMITA","05:30"],["HATILLO","07:25"],["DIRECTO UFPS","09:36"],["NUEVA ESPAÑA","11:14"],["DIRECTO UFPS","13:16"],["DIRECTO UFPS","14:56"],["ERMITA","16:26"],["DIRECTO UFPS","18:32"]],
  "D10": [["DIRECTO UFPS","05:32"],["NUEVA ESPAÑA","07:14"],["DIRECTO UFPS","09:04"],["ERMITA","10:34"],["DIRECTO UFPS","12:28"],["DIRECTO UFPS","14:08"],["HATILLO","15:45"],["DIRECTO UFPS","18:00"]],
  "D11": [["CIRCUNVALAR UFPS","05:33"],["DIRECTO UFPS","07:04"],["HATILLO","08:40"],["DIRECTO UFPS","10:52"],["ERMITA","12:26"],["DIRECTO UFPS","14:20"],["NUEVA ESPAÑA","15:44"],["DIRECTO UFPS","17:40"]],
  "D12": [["NUEVA ESPAÑA","05:34"],["DIRECTO UFPS","07:24"],["ERMITA","08:58"],["HATILLO","10:45"],["DIRECTO UFPS","13:12"],["DIRECTO UFPS","14:44"],["DIRECTO UFPS","16:20"],["DIRECTO UFPS","17:56"]],
  "D13": [["DIRECTO UFPS","05:36"],["CIRCUNVALAR UFPS","07:18"],["DIRECTO UFPS","08:40"],["NUEVA ESPAÑA","10:14"],["DIRECTO UFPS","11:56"],["DIRECTO UFPS","13:44"],["ERMITA","15:22"],["DIRECTO UFPS","17:28"]],
  "D14": [["DIRECTO UFPS","05:40"],["DIRECTO UFPS","07:20"],["DIRECTO UFPS","08:56"],["DIRECTO UFPS","10:24"],["ERMITA","11:54"],["DIRECTO UFPS","13:56"],["NUEVA ESPAÑA","15:14"],["DIRECTO UFPS","17:16"]],
  "D15": [["CIRCUNVALAR UFPS","05:43"],["DIRECTO UFPS","07:12"],["NUEVA ESPAÑA","08:44"],["DIRECTO UFPS","10:20"],["DIRECTO UFPS","11:52"],["HATILLO","13:40"],["DIRECTO UFPS","15:48"],["ERMITA","16:58"]],
  "D16": [["NUEVA ESPAÑA","05:44"],["DIRECTO UFPS","07:32"],["DIRECTO UFPS","09:08"],["DIRECTO UFPS","10:40"],["ERMITA","12:10"],["HATILLO","14:05"],["DIRECTO UFPS","16:16"],["DIRECTO UFPS","17:52"]],
  "D17": [["DIRECTO UFPS","05:44"],["NUEVA ESPAÑA","07:24"],["DIRECTO UFPS","09:12"],["DIRECTO UFPS","10:44"],["DIRECTO UFPS","12:16"],["ERMITA","13:46"],["CIRCUNVALAR UFPS","15:38"],["DIRECTO UFPS","17:20"]],
  "D18": [["HATILLO","05:45"],["ERMITA","07:54"],["DIRECTO UFPS","09:40"],["DIRECTO UFPS","11:16"],["NUEVA ESPAÑA","13:04"],["DIRECTO UFPS","14:52"],["DIRECTO UFPS","16:28"],["DIRECTO UFPS","18:12"]],
  "D19": [["ERMITA","05:46"],["DIRECTO UFPS","07:40"],["CIRCUNVALAR UFPS","09:18"],["DIRECTO UFPS","10:36"],["DIRECTO UFPS","12:12"],["DIRECTO UFPS","14:00"],["NUEVA ESPAÑA","15:24"],["DIRECTO UFPS","17:24"]],
  "D20": [["DIRECTO UFPS","05:48"],["CIRCUNVALAR UFPS","07:28"],["DIRECTO UFPS","08:52"],["HATILLO","10:20"],["DIRECTO UFPS","12:36"],["DIRECTO UFPS","14:16"],["NUEVA ESPAÑA","15:34"],["ERMITA","16:42"]],
  "D21": [["DIRECTO UFPS","05:52"],["DIRECTO UFPS","07:28"],["NUEVA ESPAÑA","09:04"],["DIRECTO UFPS","10:48"],["ERMITA","13:14"],["DIRECTO UFPS","15:12"],["DIRECTO UFPS","16:48"],["DIRECTO UFPS","18:44"]],
  "D22": [["CIRCUNVALAR UFPS","05:53"],["ERMITA","07:22"],["DIRECTO UFPS","09:16"],["NUEVA ESPAÑA","10:34"],["DIRECTO UFPS","12:20"],["DIRECTO UFPS","14:04"],["DIRECTO UFPS","15:44"],["DIRECTO UFPS","17:32"]],
  "D23": [["DIRECTO UFPS","05:56"],["NUEVA ESPAÑA","07:34"],["DIRECTO UFPS","09:24"],["DIRECTO UFPS","10:56"],["DIRECTO UFPS","12:32"],["DIRECTO UFPS","14:12"],["ERMITA","15:38"],["DIRECTO UFPS","17:36"]],
  "D24": [["DIRECTO UFPS","06:00"],["CIRCUNVALAR UFPS","07:38"],["HATILLO","09:05"],["DIRECTO UFPS","11:20"],["ERMITA","12:58"],["DIRECTO UFPS","14:48"],["NUEVA ESPAÑA","16:24"],["DIRECTO UFPS","18:20"]],
  "D25": [["ERMITA","06:02"],["HATILLO","07:50"],["DIRECTO UFPS","09:56"],["CIRCUNVALAR UFPS","11:28"],["DIRECTO UFPS","13:04"],["DIRECTO UFPS","14:40"],["DIRECTO UFPS","16:12"],["NUEVA ESPAÑA","17:14"]],
  "D26": [["DIRECTO UFPS","06:04"],["ERMITA","07:38"],["DIRECTO UFPS","09:28"],["NUEVA ESPAÑA","11:04"],["DIRECTO UFPS","13:00"],["DIRECTO UFPS","14:36"],["HATILLO","16:10"],["DIRECTO UFPS","18:40"]],
  "D27": [["DIRECTO UFPS","06:08"],["NUEVA ESPAÑA","07:44"],["ERMITA","09:30"],["CIRCUNVALAR UFPS","11:18"],["DIRECTO UFPS","12:48"],["DIRECTO UFPS","14:28"],["DIRECTO UFPS","15:56"],["DIRECTO UFPS","17:44"]],
  "D28": [["HATILLO","06:10"],["DIRECTO UFPS","08:20"],["DIRECTO UFPS","09:48"],["ERMITA","11:22"],["NUEVA ESPAÑA","13:14"],["DIRECTO UFPS","15:04"],["DIRECTO UFPS","16:36"],["DIRECTO UFPS","18:24"]],
  "D29": [["DIRECTO UFPS","06:12"],["DIRECTO UFPS","07:44"],["DIRECTO UFPS","09:20"],["NUEVA ESPAÑA","10:54"],["DIRECTO UFPS","12:44"],["DIRECTO UFPS","14:24"],["ERMITA","15:54"],["DIRECTO UFPS","17:48"]],
  "D30": [["DIRECTO UFPS","06:16"],["DIRECTO UFPS","07:48"],["NUEVA ESPAÑA","09:24"],["DIRECTO UFPS","11:12"],["DIRECTO UFPS","12:56"],["HATILLO","14:30"],["ERMITA","16:10"],["DIRECTO UFPS","18:08"]],
  "D31": [["ERMITA","06:18"],["DIRECTO UFPS","08:04"],["NUEVA ESPAÑA","09:34"],["DIRECTO UFPS","11:24"],["HATILLO","13:15"],["CIRCUNVALAR UFPS","15:28"],["DIRECTO UFPS","16:56"]],
  "D32": [["DIRECTO UFPS","06:20"],["DIRECTO UFPS","07:52"],["CIRCUNVALAR UFPS","09:28"],["ERMITA","10:50"],["HATILLO","12:50"],["DIRECTO UFPS","15:08"],["NUEVA ESPAÑA","16:44"],["DIRECTO UFPS","18:52"]],
  "D33": [["DIRECTO UFPS","06:24"],["DIRECTO UFPS","07:56"],["HATILLO","09:30"],["CIRCUNVALAR UFPS","11:38"],["DIRECTO UFPS","12:24"],["ERMITA","14:02"],["DIRECTO UFPS","15:52"],["NUEVA ESPAÑA","17:34"]],
  "D34": [["DIRECTO UFPS","06:28"],["DIRECTO UFPS","08:00"],["DIRECTO UFPS","09:32"],["ERMITA","11:06"],["DIRECTO UFPS","13:08"],["NUEVA ESPAÑA","14:44"],["DIRECTO UFPS","16:32"],["DIRECTO UFPS","18:16"]],
  "D35": [["DIRECTO UFPS","06:32"],["NUEVA ESPAÑA","08:04"],["DIRECTO UFPS","09:44"],["HATILLO","11:10"],["ERMITA","13:30"],["DIRECTO UFPS","15:24"],["DIRECTO UFPS","17:08"]],
  "D36": [["NUEVA ESPAÑA","06:34"],["DIRECTO UFPS","08:16"],["ERMITA","09:46"],["HATILLO","11:35"],["DIRECTO UFPS","13:36"],["CIRCUNVALAR UFPS","15:18"],["DIRECTO UFPS","16:40"],["DIRECTO UFPS","18:28"]],
  "D37": [["ERMITA","06:34"],["NUEVA ESPAÑA","08:24"],["DIRECTO UFPS","10:00"],["DIRECTO UFPS","11:32"],["DIRECTO UFPS","13:20"],["DIRECTO UFPS","15:00"],["HATILLO","16:35"]],
  "D38": [["HATILLO","06:35"],["ERMITA","08:26"],["DIRECTO UFPS","10:04"],["NUEVA ESPAÑA","11:34"],["DIRECTO UFPS","13:32"],["DIRECTO UFPS","15:16"],["DIRECTO UFPS","17:00"]],
  "D39": [["DIRECTO UFPS","06:36"],["DIRECTO UFPS","08:08"],["CIRCUNVALAR UFPS","09:38"],["DIRECTO UFPS","11:04"],["ERMITA","12:42"],["DIRECTO UFPS","14:32"],["DIRECTO UFPS","16:00"],["NUEVA ESPAÑA","17:04"]],
  "D40": [["DIRECTO UFPS","06:40"],["ERMITA","08:10"],["NUEVA ESPAÑA","09:54"],["DIRECTO UFPS","11:36"],["CIRCUNVALAR UFPS","13:28"],["HATILLO","14:55"],["DIRECTO UFPS","17:12"]],
  "D41": [["DIRECTO UFPS","06:44"],["DIRECTO UFPS","08:12"],["NUEVA ESPAÑA","09:44"],["DIRECTO UFPS","11:28"],["CIRCUNVALAR UFPS","13:18"],["ERMITA","14:34"],["DIRECTO UFPS","16:24"],["DIRECTO UFPS","18:04"]],
  "D42": [["DIRECTO UFPS","06:48"],["HATILLO","08:15"],["ERMITA","10:02"],["DIRECTO UFPS","11:40"],["NUEVA ESPAÑA","13:24"],["DIRECTO UFPS","15:20"],["DIRECTO UFPS","17:04"]],
  "D43": [["ERMITA","06:50"],["DIRECTO UFPS","08:28"],["HATILLO","09:55"],["DIRECTO UFPS","11:44"],["DIRECTO UFPS","13:28"],["NUEVA ESPAÑA","15:04"],["DIRECTO UFPS","16:52"],["DIRECTO UFPS","18:48"]],
  "D44": [["DIRECTO UFPS","06:52"],["DIRECTO UFPS","08:24"],["DIRECTO UFPS","09:52"],["NUEVA ESPAÑA","11:24"],["DIRECTO UFPS","13:24"],["ERMITA","14:50"],["DIRECTO UFPS","16:44"],["DIRECTO UFPS","18:36"]]
};

// Tarjetas Maestras Oficiales Validadas para 44 Vehículos - AGUAS CLARAS L-V (319 viajes, Dúo AC+Llano 102m)
window.MASTER_AGUAS_CLARAS_LV_44 = {
  "D1": [["JUAN XXIII","05:12"],["AGUAS CLARAS","06:46"],["LLANO","08:28"],["AGUAS CLARAS","13:34"],["LLANO","15:16"],["NUEVA ESPAÑA","16:24"],["JUAN XXIII","17:52"]],
  "D2": [["NUEVA ESPAÑA","05:14"],["JUAN XXIII","09:12"],["AGUAS CLARAS","13:46"],["LLANO","15:28"],["HATILLO","16:35"],["JUAN XXIII","18:40"]],
  "D3": [["JUAN XXIII","05:18"],["HATILLO","07:00"],["AGUAS CLARAS","13:10"],["LLANO","14:52"],["JUAN XXIII","16:00"],["NUEVA ESPAÑA","17:34"]],
  "D4": [["HATILLO","05:20"],["JUAN XXIII","08:48"],["AGUAS CLARAS","10:10"],["LLANO","11:52"],["JUAN XXIII","14:00"],["AGUAS CLARAS","15:22"],["LLANO","17:04"]],
  "D5": [["AGUAS CLARAS","05:22"],["JUAN XXIII","09:24"],["JUAN XXIII","10:48"],["JUAN XXIII","12:24"],["AGUAS CLARAS","15:10"],["LLANO","16:52"],["JUAN XXIII","18:08"]],
  "D6": [["NUEVA ESPAÑA","05:24"],["AGUAS CLARAS","07:34"],["LLANO","09:16"],["AGUAS CLARAS","13:22"],["LLANO","15:04"],["HATILLO","16:10"],["JUAN XXIII","18:00"]],
  "D7": [["JUAN XXIII","05:24"],["JUAN XXIII","07:24"],["AGUAS CLARAS","12:58"],["LLANO","14:40"],["JUAN XXIII","15:36"],["NUEVA ESPAÑA","17:14"]],
  "D8": [["LLANO","05:28"],["LLANO","07:04"],["NUEVA ESPAÑA","08:24"],["LLANO","10:40"],["LLANO","12:28"],["JUAN XXIII","13:44"],["JUAN XXIII","18:06"]],
  "D9": [["JUAN XXIII","05:30"],["LLANO","07:16"],["AGUAS CLARAS","11:46"],["LLANO","13:28"],["HATILLO","14:30"],["JUAN XXIII","16:16"],["JUAN XXIII","18:12"]],
  "D10": [["AGUAS CLARAS","05:34"],["NUEVA ESPAÑA","09:44"],["JUAN XXIII","11:12"],["JUAN XXIII","12:48"],["HATILLO","14:05"],["JUAN XXIII","15:44"],["JUAN XXIII","17:18"]],
  "D11": [["NUEVA ESPAÑA","05:34"],["NUEVA ESPAÑA","09:54"],["AGUAS CLARAS","12:46"],["LLANO","14:28"],["JUAN XXIII","15:30"],["HATILLO","17:00"]],
  "D12": [["JUAN XXIII","05:36"],["AGUAS CLARAS","07:10"],["JUAN XXIII","11:18"],["HATILLO","12:50"],["JUAN XXIII","14:32"],["JUAN XXIII","15:52"],["NUEVA ESPAÑA","17:24"]],
  "D13": [["LLANO","05:40"],["JUAN XXIII","07:36"],["LLANO","08:52"],["JUAN XXIII","10:08"],["AGUAS CLARAS","11:58"],["LLANO","13:40"],["JUAN XXIII","18:18"]],
  "D14": [["NUEVA ESPAÑA","05:44"],["JUAN XXIII","07:12"],["AGUAS CLARAS","08:34"],["JUAN XXIII","11:24"],["AGUAS CLARAS","14:10"],["NUEVA ESPAÑA","17:04"],["JUAN XXIII","18:32"]],
  "D15": [["JUAN XXIII","05:44"],["NUEVA ESPAÑA","07:14"],["JUAN XXIII","08:24"],["AGUAS CLARAS","09:46"],["LLANO","11:28"],["HATILLO","15:20"],["JUAN XXIII","18:24"]],
  "D16": [["HATILLO","05:45"],["JUAN XXIII","07:30"],["AGUAS CLARAS","08:58"],["NUEVA ESPAÑA","11:44"],["AGUAS CLARAS","14:34"],["LLANO","16:16"],["JUAN XXIII","17:30"]],
  "D17": [["AGUAS CLARAS","05:46"],["LLANO","07:28"],["JUAN XXIII","08:32"],["JUAN XXIII","09:52"],["NUEVA ESPAÑA","11:24"],["AGUAS CLARAS","15:46"],["LLANO","17:28"]],
  "D18": [["JUAN XXIII","05:52"],["AGUAS CLARAS","07:22"],["LLANO","09:04"],["NUEVA ESPAÑA","11:34"],["NUEVA ESPAÑA","15:24"],["JUAN XXIII","16:48"],["JUAN XXIII","18:24"]],
  "D19": [["LLANO","05:52"],["NUEVA ESPAÑA","08:04"],["LLANO","10:16"],["JUAN XXIII","11:30"],["JUAN XXIII","13:30"],["LLANO","15:52"],["JUAN XXIII","18:30"]],
  "D20": [["AGUAS CLARAS","05:58"],["LLANO","07:40"],["NUEVA ESPAÑA","08:44"],["JUAN XXIII","10:00"],["NUEVA ESPAÑA","13:04"],["JUAN XXIII","17:24"]],
  "D21": [["JUAN XXIII","06:00"],["HATILLO","07:25"],["AGUAS CLARAS","10:34"],["LLANO","12:16"],["NUEVA ESPAÑA","13:24"],["JUAN XXIII","16:08"],["JUAN XXIII","17:36"]],
  "D22": [["LLANO","06:04"],["JUAN XXIII","07:18"],["HATILLO","08:40"],["AGUAS CLARAS","10:22"],["LLANO","12:04"],["JUAN XXIII","13:12"],["JUAN XXIII","18:36"]],
  "D23": [["JUAN XXIII","06:08"],["JUAN XXIII","10:16"],["HATILLO","11:35"],["JUAN XXIII","13:24"],["JUAN XXIII","14:48"],["AGUAS CLARAS","16:10"],["LLANO","17:52"]],
  "D24": [["AGUAS CLARAS","06:10"],["LLANO","07:52"],["NUEVA ESPAÑA","09:04"],["JUAN XXIII","10:24"],["JUAN XXIII","11:44"],["HATILLO","13:15"],["JUAN XXIII","18:42"]],
  "D25": [["HATILLO","06:10"],["JUAN XXIII","07:52"],["JUAN XXIII","09:18"],["AGUAS CLARAS","10:46"],["JUAN XXIII","13:36"],["NUEVA ESPAÑA","15:04"],["JUAN XXIII","16:24"],["JUAN XXIII","18:00"]],
  "D26": [["JUAN XXIII","06:16"],["JUAN XXIII","09:04"],["HATILLO","10:20"],["NUEVA ESPAÑA","14:44"],["AGUAS CLARAS","15:58"],["LLANO","17:40"],["JUAN XXIII","18:56"]],
  "D27": [["LLANO","06:16"],["NUEVA ESPAÑA","07:24"],["JUAN XXIII","08:40"],["HATILLO","09:55"],["AGUAS CLARAS","11:34"],["LLANO","13:16"],["JUAN XXIII","18:48"]],
  "D28": [["AGUAS CLARAS","06:22"],["LLANO","08:04"],["NUEVA ESPAÑA","09:14"],["JUAN XXIII","10:32"],["JUAN XXIII","12:00"],["HATILLO","14:55"],["AGUAS CLARAS","16:46"],["LLANO","18:28"]],
  "D29": [["JUAN XXIII","06:24"],["JUAN XXIII","07:44"],["HATILLO","09:05"],["JUAN XXIII","10:56"],["AGUAS CLARAS","12:22"],["LLANO","14:04"],["JUAN XXIII","15:12"],["NUEVA ESPAÑA","16:44"],["JUAN XXIII","18:54"]],
  "D30": [["LLANO","06:28"],["NUEVA ESPAÑA","07:34"],["JUAN XXIII","08:56"],["NUEVA ESPAÑA","10:14"],["AGUAS CLARAS","11:22"],["LLANO","13:04"],["JUAN XXIII","19:00"]],
  "D31": [["JUAN XXIII","06:32"],["HATILLO","07:50"],["AGUAS CLARAS","09:34"],["LLANO","11:16"],["JUAN XXIII","13:52"],["NUEVA ESPAÑA","15:14"],["JUAN XXIII","16:40"],["JUAN XXIII","18:16"]],
  "D32": [["AGUAS CLARAS","06:34"],["LLANO","08:16"],["NUEVA ESPAÑA","09:24"],["JUAN XXIII","10:40"],["NUEVA ESPAÑA","13:34"],["JUAN XXIII","14:56"],["AGUAS CLARAS","16:22"],["LLANO","18:04"]],
  "D33": [["NUEVA ESPAÑA","06:34"],["AGUAS CLARAS","07:46"],["LLANO","09:28"],["NUEVA ESPAÑA","10:34"],["JUAN XXIII","11:52"],["AGUAS CLARAS","14:46"],["LLANO","16:28"],["JUAN XXIII","17:44"]],
  "D34": [["HATILLO","06:35"],["AGUAS CLARAS","08:10"],["LLANO","09:52"],["NUEVA ESPAÑA","11:04"],["JUAN XXIII","12:32"],["JUAN XXIII","14:08"],["JUAN XXIII","19:06"]],
  "D35": [["JUAN XXIII","06:40"],["AGUAS CLARAS","07:58"],["LLANO","09:40"],["HATILLO","10:45"],["JUAN XXIII","12:40"],["AGUAS CLARAS","13:58"],["LLANO","15:40"],["JUAN XXIII","16:56"]],
  "D36": [["LLANO","06:40"],["NUEVA ESPAÑA","07:44"],["AGUAS CLARAS","09:10"],["LLANO","10:52"],["JUAN XXIII","12:08"],["AGUAS CLARAS","14:22"],["LLANO","16:04"],["JUAN XXIII","19:12"]],
  "D37": [["JUAN XXIII","06:48"],["JUAN XXIII","08:08"],["JUAN XXIII","09:30"],["AGUAS CLARAS","10:58"],["LLANO","12:40"],["NUEVA ESPAÑA","13:44"],["JUAN XXIII","15:04"],["JUAN XXIII","16:32"],["JUAN XXIII","19:18"]],
  "D38": [["LLANO","06:52"],["JUAN XXIII","08:00"],["HATILLO","09:30"],["AGUAS CLARAS","11:10"],["LLANO","12:52"],["JUAN XXIII","14:40"],["JUAN XXIII","19:24"]],
  "D39": [["JUAN XXIII","06:56"],["HATILLO","08:15"],["AGUAS CLARAS","09:58"],["LLANO","11:40"],["JUAN XXIII","12:56"],["JUAN XXIII","14:16"],["AGUAS CLARAS","15:34"],["LLANO","17:16"]],
  "D40": [["AGUAS CLARAS","06:58"],["LLANO","08:40"],["JUAN XXIII","09:44"],["HATILLO","11:10"],["JUAN XXIII","13:04"],["NUEVA ESPAÑA","14:24"],["NUEVA ESPAÑA","15:34"],["JUAN XXIII","17:04"]],
  "D41": [["NUEVA ESPAÑA","07:04"],["JUAN XXIII","08:16"],["JUAN XXIII","09:36"],["JUAN XXIII","11:04"],["AGUAS CLARAS","12:34"],["LLANO","14:16"],["JUAN XXIII","15:18"],["JUAN XXIII","19:30"]],
  "D42": [["JUAN XXIII","07:04"],["AGUAS CLARAS","08:22"],["LLANO","10:04"],["NUEVA ESPAÑA","11:14"],["JUAN XXIII","13:18"],["AGUAS CLARAS","14:58"],["LLANO","16:40"],["JUAN XXIII","19:36"]],
  "D43": [["AGUAS CLARAS","08:46"],["LLANO","10:28"],["JUAN XXIII","11:36"],["NUEVA ESPAÑA","13:14"],["JUAN XXIII","14:24"],["NUEVA ESPAÑA","15:44"],["JUAN XXIII","17:12"],["JUAN XXIII","18:48"]],
  "D44": [["NUEVA ESPAÑA","09:34"],["NUEVA ESPAÑA","10:54"],["JUAN XXIII","12:16"],["HATILLO","13:40"],["JUAN XXIII","15:24"],["AGUAS CLARAS","16:58"],["LLANO","18:40"]]
};

// Tarjetas Maestras Oficiales Sábado Mañana Aguas Claras (44 vehículos)
window.MASTER_AGUAS_CLARAS_SAB_44 = {
  "D1": [["JUAN XXIII","05:12"],["NUEVA ESPAÑA","07:14"],["JUAN XXIII","09:30"],["AGUAS CLARAS","12:58"],["LLANO","14:40"]],
  "D2": [["NUEVA ESPAÑA","05:14"],["AGUAS CLARAS","07:10"],["LLANO","08:52"],["JUAN XXIII","09:52"],["JUAN XXIII","11:18"]],
  "D3": [["JUAN XXIII","05:18"],["AGUAS CLARAS","07:22"],["LLANO","09:04"],["JUAN XXIII","10:08"],["NUEVA ESPAÑA","11:34"]],
  "D4": [["HATILLO","05:20"],["JUAN XXIII","07:44"],["NUEVA ESPAÑA","09:44"],["AGUAS CLARAS","13:10"],["LLANO","14:52"]],
  "D5": [["AGUAS CLARAS","05:22"],["LLANO","07:04"],["JUAN XXIII","08:00"],["JUAN XXIII","09:18"],["JUAN XXIII","11:04"]],
  "D6": [["NUEVA ESPAÑA","05:24"],["JUAN XXIII","07:18"],["HATILLO","09:30"],["AGUAS CLARAS","13:34"],["LLANO","15:16"]],
  "D7": [["JUAN XXIII","05:24"],["JUAN XXIII","07:24"],["NUEVA ESPAÑA","09:34"],["AGUAS CLARAS","12:46"],["LLANO","14:28"]],
  "D8": [["LLANO","05:28"],["JUAN XXIII","07:12"],["NUEVA ESPAÑA","09:14"],["AGUAS CLARAS","12:34"],["LLANO","14:16"]],
  "D9": [["JUAN XXIII","05:30"],["HATILLO","07:25"],["AGUAS CLARAS","10:22"],["LLANO","12:04"],["NUEVA ESPAÑA","13:24"]],
  "D10": [["AGUAS CLARAS","05:34"],["LLANO","07:16"],["HATILLO","08:15"],["JUAN XXIII","10:00"],["JUAN XXIII","11:24"]],
  "D11": [["NUEVA ESPAÑA","05:34"],["JUAN XXIII","07:30"],["HATILLO","09:55"]],
  "D12": [["JUAN XXIII","05:36"],["AGUAS CLARAS","07:34"],["LLANO","09:16"],["JUAN XXIII","10:16"],["HATILLO","11:35"]],
  "D13": [["LLANO","05:40"],["NUEVA ESPAÑA","07:24"],["AGUAS CLARAS","09:34"],["LLANO","11:16"],["JUAN XXIII","12:48"]],
  "D14": [["NUEVA ESPAÑA","05:44"],["JUAN XXIII","07:36"],["AGUAS CLARAS","09:58"],["LLANO","11:40"],["HATILLO","13:15"]],
  "D15": [["JUAN XXIII","05:44"],["NUEVA ESPAÑA","07:44"],["AGUAS CLARAS","10:10"],["LLANO","11:52"],["JUAN XXIII","13:18"]],
  "D16": [["HATILLO","05:45"],["JUAN XXIII","08:08"],["AGUAS CLARAS","10:46"],["LLANO","12:28"],["NUEVA ESPAÑA","13:34"]],
  "D17": [["AGUAS CLARAS","05:46"],["LLANO","07:28"],["NUEVA ESPAÑA","08:24"],["JUAN XXIII","09:44"],["HATILLO","11:10"]],
  "D18": [["JUAN XXIII","05:52"],["AGUAS CLARAS","07:46"],["LLANO","09:28"],["NUEVA ESPAÑA","10:34"],["JUAN XXIII","12:00"]],
  "D19": [["LLANO","05:52"],["NUEVA ESPAÑA","07:34"],["AGUAS CLARAS","09:46"],["LLANO","11:28"],["HATILLO","12:50"]],
  "D20": [["AGUAS CLARAS","05:58"],["LLANO","07:40"],["HATILLO","08:40"],["JUAN XXIII","10:32"],["JUAN XXIII","12:08"]],
  "D21": [["JUAN XXIII","06:00"],["AGUAS CLARAS","07:58"],["LLANO","09:40"],["HATILLO","10:45"],["JUAN XXIII","13:04"]],
  "D22": [["LLANO","06:04"],["HATILLO","07:50"],["AGUAS CLARAS","10:58"],["LLANO","12:40"]],
  "D23": [["JUAN XXIII","06:08"],["NUEVA ESPAÑA","08:04"],["AGUAS CLARAS","10:34"],["LLANO","12:16"],["JUAN XXIII","13:30"]],
  "D24": [["AGUAS CLARAS","06:10"],["LLANO","07:52"],["JUAN XXIII","08:48"],["NUEVA ESPAÑA","10:14"],["JUAN XXIII","11:30"]],
  "D25": [["HATILLO","06:10"],["AGUAS CLARAS","08:34"],["LLANO","10:16"],["JUAN XXIII","11:12"],["NUEVA ESPAÑA","13:04"]],
  "D26": [["JUAN XXIII","06:16"],["AGUAS CLARAS","08:10"],["LLANO","09:52"],["NUEVA ESPAÑA","10:54"],["JUAN XXIII","12:24"]],
  "D27": [["LLANO","06:16"],["JUAN XXIII","07:52"],["NUEVA ESPAÑA","09:54"],["AGUAS CLARAS","13:22"],["LLANO","15:04"]],
  "D28": [["AGUAS CLARAS","06:22"],["LLANO","08:04"],["NUEVA ESPAÑA","09:04"],["JUAN XXIII","10:24"],["JUAN XXIII","11:44"]],
  "D29": [["JUAN XXIII","06:24"],["AGUAS CLARAS","08:22"],["LLANO","10:04"],["NUEVA ESPAÑA","11:04"],["JUAN XXIII","12:56"]],
  "D30": [["LLANO","06:28"],["JUAN XXIII","08:16"],["HATILLO","10:20"]],
  "D31": [["JUAN XXIII","06:32"],["JUAN XXIII","08:40"],["NUEVA ESPAÑA","11:14"]],
  "D32": [["AGUAS CLARAS","06:34"],["LLANO","08:16"],["JUAN XXIII","09:12"],["JUAN XXIII","10:40"],["JUAN XXIII","12:16"]],
  "D33": [["NUEVA ESPAÑA","06:34"],["JUAN XXIII","08:32"],["AGUAS CLARAS","11:22"],["LLANO","13:04"]],
  "D34": [["HATILLO","06:35"],["AGUAS CLARAS","08:58"],["LLANO","10:40"],["JUAN XXIII","11:36"],["NUEVA ESPAÑA","13:14"]],
  "D35": [["JUAN XXIII","06:40"],["AGUAS CLARAS","08:46"],["LLANO","10:28"],["NUEVA ESPAÑA","11:24"],["JUAN XXIII","13:12"]],
  "D36": [["LLANO","06:40"],["JUAN XXIII","08:24"],["AGUAS CLARAS","11:10"],["LLANO","12:52"]],
  "D37": [["AGUAS CLARAS","06:46"],["LLANO","08:28"],["NUEVA ESPAÑA","09:24"],["JUAN XXIII","10:48"],["JUAN XXIII","12:32"]],
  "D38": [["JUAN XXIII","06:48"],["JUAN XXIII","08:56"],["NUEVA ESPAÑA","11:44"]],
  "D39": [["LLANO","06:52"],["NUEVA ESPAÑA","08:44"],["AGUAS CLARAS","11:34"],["LLANO","13:16"]],
  "D40": [["JUAN XXIII","06:56"],["JUAN XXIII","09:04"],["AGUAS CLARAS","11:46"],["LLANO","13:28"]],
  "D41": [["AGUAS CLARAS","06:58"],["LLANO","08:40"],["JUAN XXIII","09:36"],["JUAN XXIII","10:56"],["JUAN XXIII","12:40"]],
  "D42": [["HATILLO","07:00"],["JUAN XXIII","09:24"],["AGUAS CLARAS","11:58"],["LLANO","13:40"]],
  "D43": [["NUEVA ESPAÑA","07:04"],["AGUAS CLARAS","09:10"],["LLANO","10:52"],["JUAN XXIII","11:52"],["JUAN XXIII","13:24"]],
  "D44": [["JUAN XXIII","07:04"],["HATILLO","09:05"],["AGUAS CLARAS","12:22"],["LLANO","14:04"]]
};
