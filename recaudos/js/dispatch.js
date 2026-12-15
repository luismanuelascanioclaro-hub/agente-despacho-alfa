/**
 * dispatch.js
 * Módulo de generación y gestión de despacho operativo para Alfa Transportes.
 *
 * TIEMPOS DE RUTA — Fuente: "TIEMPOS IDEALES.xlsb" (actualizado 2026-05-02)
 * Todos los tiempos son desde SALIDA OASIS hasta LLEGADA ALFA (o terminal final).
 * Espera fija entre viajes: 8 minutos (aplica después de CADA viaje).
 *
 *  Ruta                | Duración (min)
 * ---------------------+---------------
 *  11 DIRECTO U        |  57
 *  13 ERMITA           |  73
 *  450 AÑOS            |  85
 *  17 NUEVA ESPAÑA     |  68
 *  18 JUAN XXIII       |  75
 *  19 HATILLO          |  95
 *  10 AGUAS CLARAS     | 106  (incluye parqueadero AC: hasta 1:47 desde salida)
 *  14 LLANO            |  75  (estimado: Oasis→UFPSO 39m→Granadino 56m→llegada ~75m)
 *  16 CIRCUNVALAR      |  80  (horarios fijos predefinidos)
 */

const DispatchLogic = {

    // ── PUNTOS DE CONTROL ──────────────────────────────────────────────────────
    // Offsets en minutos desde la SALIDA OASIS. Fuente: TIEMPOS IDEALES.xlsb
    ROUTE_CHECKPOINTS: {
        '11_DIRECTO_U': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '🎨 Bellas Artes',    offset: 20 },
            { name: '🎓 Llegada UFPSO',   offset: 32 },
            { name: '🎓 Salida UFPSO',    offset: 36 },
            { name: '🏪 La Cava',         offset: 49 },
            { name: '🏁 Llegada ALFA',    offset: 57 }
        ],
        '13_ERMITA': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '🎨 Bellas Artes',    offset: 21 },
            { name: '🪖 Batallón SU',     offset: 38 },
            { name: '🪖 Batallón BA',     offset: 58 },
            { name: '🏁 Llegada ALFA',    offset: 73 }
        ],
        '17_NVA_ESPANA': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '🎓 Llegada UFPSO',   offset: 33 },
            { name: '🎓 Salida UFPSO',    offset: 37 },
            { name: '🏪 La Cava',         offset: 51 },
            { name: '🏁 Llegada ALFA',    offset: 68 }
        ],
        '450_ANOS': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '🎨 Bellas Artes',    offset: 37 },
            { name: '🏪 La Cava',         offset: 65 },
            { name: '🏁 Llegada ALFA',    offset: 85 }
        ],
        '16_CIRCUNVALAR': [
            { name: '🏁 Llegada ALFA',    offset: 80 }
        ],
        '19_HATILLO': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '🎓 Llegada UFPSO',   offset: 47 },
            { name: '🎓 Salida UFPSO',    offset: 51 },
            { name: '🏪 La Cava',         offset: 61 },
            { name: '📍 Miguel Mezclas',  offset: 76 },
            { name: '🏁 Llegada ALFA',    offset: 95 }
        ],
        '18_JUAN_XXIII': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '📍 V. Primo',        offset: 24 },
            { name: '🎓 Llegada UFPSO',   offset: 36 },
            { name: '🎓 Salida UFPSO',    offset: 40 },
            { name: '🏪 La Cava',         offset: 54 },
            { name: '🏁 Llegada ALFA',    offset: 75 }
        ],
        '10_AGUAS_CLARAS': [
            { name: '🚔 Puente Policía',  offset:  8 },
            { name: '⚖️ Fiscalía',        offset: 16 },
            { name: '🎨 Bellas Artes',    offset: 27 },
            { name: '🎓 Llegada UFPSO',   offset: 39 },
            { name: '🎓 Salida UFPSO',    offset: 43 },
            { name: '🌳 Granadino',       offset: 59 },
            { name: '🏁 Llegada AC',      offset: 95 },
            { name: '🅿️ Parqueadero AC',  offset: 106 }
        ],
        '14_LLANO': [
            { name: '🚔 Puente Policía',  offset: 16 },
            { name: '🎨 Bellas Artes',    offset: 27 },
            { name: '🎓 Llegada UFPSO',   offset: 39 },
            { name: '🎓 Salida UFPSO',    offset: 43 },
            { name: '🌳 Granadino',       offset: 56 },
            { name: '🏁 Llegada ALFA',    offset: 75 }
        ]
    },

    // duration = minutos desde SALIDA OASIS hasta LLEGADA ALFA/terminal (TIEMPOS IDEALES)
    DISTRIBUTIONS: {
        1: [
            { id: '11_DIRECTO_U',   name: '11 DIRECTO U',        freq:  4, duration:  57, category: 'PROTECTED' },
            { id: '13_ERMITA',      name: '13 ERMITA',            freq: 15, duration:  73, category: 'REGULAR' },
            { id: '17_NVA_ESPANA',  name: '17 NUEVA ESPAÑA - U',  freq: 10, duration:  68, category: 'A' },
            { id: '450_ANOS',       name: '450 AÑOS',              freq: 30, duration:  85, category: 'REGULAR' },
            { 
                id: '16_CIRCUNVALAR', 
                name: '16 CIRCUNVALAR - U', 
                duration: 80, 
                category: 'A',
                fixedTimes: [
                    438, 448, 458, // 7:18, 7:28, 7:38
                    558, 568, 578, // 9:18, 9:28, 9:38
                    678, 688, 698, // 11:18, 11:28, 11:38
                    798, 808, 818, // 1:18, 1:28, 1:38 PM
                    918, 928, 938, // 3:18, 3:28, 3:38 PM
                    978, 988, 998  // 4:18, 4:28, 4:38 PM
                ]
            },
            { id: '19_HATILLO',     name: '19 HATILLO',           freq: 25, duration:  95, category: 'REGULAR' }
        ],
        2: [
            { id: '18_JUAN_XXIII',  name: '18 JUAN XXIII - U',   freq:  8, duration:  75, category: 'REGULAR' },
            { id: '10_AGUAS_CLARAS',name: '10 AGUAS CLARAS - U',  freq: 12, duration: 106, category: 'REGULAR' },
            { id: '17_NVA_ESPANA',  name: '17 NUEVA ESPAÑA - U',  freq: 10, duration:  68, category: 'A' },
            { id: '14_LLANO',       name: '14 LLANO - U',         freq: 12, duration:  75, category: 'REGULAR' },
            { id: '19_HATILLO',     name: '19 HATILLO',           freq: 25, duration:  95, category: 'REGULAR' }
        ]
    },

    START_TIME: { hours: 5, minutes: 12 },
    END_TIME:   { hours: 18, minutes: 0 },
    // Tiempo de espera fijo entre viajes (TIEMPOS IDEALES: 8 minutos, aplica después de CADA viaje)
    REST_TIME_MINS: 8,

    /**
     * Convierte objeto hora a minutos desde medianoche
     */
    toMins(h, m) { return h * 60 + m; },

    /**
     * Convierte minutos desde medianoche a string HH:MM
     */
    toTimeStr(mins) {
        const h = Math.floor(mins / 60);
        const m = Math.floor(mins % 60);
        const ampm = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
    },

    /**
     * Genera la estructura de N Tarjetas para una distribución dada.
     * @param {number} distId 1 o 2
     * @param {number} numCards típicamente 45, pero puede ser menor (ej. 44, 43)
     */
    generatePremeditatedCards(distId, numCards) {
        const routes = this.DISTRIBUTIONS[distId];
        if (!routes) throw new Error("Distribución no válida");

        let cards = Array.from({ length: numCards }, (_, i) => ({
            id: i + 1,
            viajes: [],
            nextAvailableMin: this.toMins(this.START_TIME.hours, this.START_TIME.minutes),
            routesCount: 0
        }));

        let startMin = this.toMins(this.START_TIME.hours, this.START_TIME.minutes);
        let endMin = this.toMins(this.END_TIME.hours, this.END_TIME.minutes);

        // Trackers de la última salida por cada ruta para respetar las frecuencias
        let lastDepartureMins = {};
        routes.forEach(r => lastDepartureMins[r.id] = startMin - r.freq);

        let currentMin = startMin;
        
        // Simulación minuto a minuto para generar las salidas
        while (currentMin < endMin) {
            // Revisamos qué rutas deben salir en este minuto
            let routesToDepart = routes.filter(r => {
                if (r.fixedTimes) {
                    return r.fixedTimes.includes(currentMin);
                }
                return currentMin >= lastDepartureMins[r.id] + r.freq;
            });

            // Ordenamos por prioridad (Categoría A primero) y luego las más atrasadas
            routesToDepart.sort((a, b) => {
                if (a.category === 'A' && b.category !== 'A') return -1;
                if (b.category === 'A' && a.category !== 'A') return 1;
                return (currentMin - lastDepartureMins[b.id]) - (currentMin - lastDepartureMins[a.id]);
            });

            for (let route of routesToDepart) {
                // Buscamos tarjetas (vehículos) disponibles en este minuto
                let availableCards = cards.filter(c => c.nextAvailableMin <= currentMin);
                if (availableCards.length === 0) continue;

                // REGLAS DE BALANCEO Y CALIDAD (Usuario):
                const restrictedIds = ['16_CIRCUNVALAR', '19_HATILLO', '17_NVA_ESPANA'];
                
                let candidates = availableCards.filter(c => {
                    const lastTrip = c.viajes[c.viajes.length - 1];
                    
                    // 1. Evitar repetición CONSECUTIVA de cualquier ruta
                    if (lastTrip && lastTrip.rutaId === route.id) return false;
                    
                    // 2. Reglas para rutas de calificación "Regular" (Circunvalar, Hatillo, Nueva España)
                    if (restrictedIds.includes(route.id)) {
                        // A. No se pueden repetir en la misma tarjeta (máximo 1 vez al día)
                        const alreadyHasThis = c.viajes.some(v => v.rutaId === route.id);
                        if (alreadyHasThis) return false;

                        // B. Evitar que coincidan las TRES en una sola tarjeta (máximo 2 de las 3)
                        const countRestricted = restrictedIds.filter(id => c.viajes.some(v => v.rutaId === id)).length;
                        if (countRestricted >= 2) return false;
                    }
                    
                    return true;
                });

                // Ordenar por tiempo de disponibilidad (FIFO)
                candidates.sort((a, b) => a.nextAvailableMin - b.nextAvailableMin);
                availableCards.sort((a, b) => a.nextAvailableMin - b.nextAvailableMin);

                // Si hay candidatos que cumplen las reglas, usamos el mejor. 
                // Si no (caso extremo de saturación), usamos el primero disponible para no bloquear el despacho.
                let card = candidates.length > 0 ? candidates[0] : availableCards[0];

                // Asignamos la ruta a la tarjeta
                card.viajes.push({
                    rutaId: route.id,
                    rutaName: route.name,
                    category: route.category,
                    salidaMin: currentMin,
                    salidaStr: this.toTimeStr(currentMin),
                    duracion: route.duration,
                    llegadaMin: currentMin + route.duration,
                    llegadaStr: this.toTimeStr(currentMin + route.duration)
                });
                
                card.routesCount++;
                lastDepartureMins[route.id] = currentMin; 

                // Espera fija de 8 min entre cada viaje (TIEMPOS IDEALES)
                card.nextAvailableMin = currentMin + route.duration + this.REST_TIME_MINS;
            }
            currentMin++; // Avanzamos 1 minuto en la simulación
        }

        // Limpiar metadatos internos y devolver tarjetas finales
        return cards.map(c => ({
            tarjetaNum: c.id,
            viajes: c.viajes
        }));
    },

    /**
     * Asigna las tarjetas generadas a los vehículos físicos basado en un algoritmo de rotación.
     * @param {Array} vehicles Array de vehículos activos
     * @param {Array} generatedCards Tarjetas generadas
     * @param {Date} date Fecha para calcular el ciclo (45 días)
     */
    assignCardsToVehicles(vehicles, generatedCards, date) {
        // Ordenamos los vehículos (por ejemplo, numInterno)
        let sortedVehicles = [...vehicles].sort((a, b) => parseInt(a.numInterno) - parseInt(b.numInterno));
        
        // Ciclo de rotación: Un día base arbitrario (Ej: 1 Enero 2026)
        const baseDate = new Date("2026-01-01T00:00:00");
        const diffTime = Math.abs(date - baseDate);
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        
        // El offset de rotación
        const numCards = generatedCards.length;
        const offset = diffDays % numCards;

        let assignment = [];
        for (let i = 0; i < sortedVehicles.length; i++) {
            if (i >= numCards) break; // Si hay más vehículos que tarjetas (no debería)

            let cardIndex = (i + offset) % numCards;
            let card = generatedCards[cardIndex];

            assignment.push({
                vehiculoId: sortedVehicles[i].id,
                numInterno: sortedVehicles[i].numInterno,
                placa: sortedVehicles[i].placa,
                tarjetaNum: card.tarjetaNum,
                viajes: card.viajes,
                fechaStr: date.toISOString().split('T')[0]
            });
        }
        return assignment;
    }
};

window.DispatchLogic = DispatchLogic;
