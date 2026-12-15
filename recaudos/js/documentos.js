let currentDocType = '';
let currentConsecutivoData = null;

// Esperar a que el DOM y la DB carguen
document.addEventListener('DOMContentLoaded', () => {
    // Si necesitas validar sesión:
    // if (!sessionStorage.getItem('alfa_user')) window.location.href = 'index.html';
    
    document.getElementById('form-title').innerText = "Cargando Base de Datos...";
    
    DB.init(() => {
        console.log("DB Loaded for Gestión Documental");
        
        // Obtener consecutivos
        if(DB.cache.doc_consecutivos && DB.cache.doc_consecutivos.length > 0) {
            currentConsecutivoData = DB.cache.doc_consecutivos[0];
        } else {
            currentConsecutivoData = { id: 'consecutivos', circular: 0, oficio: 0, pazysalvo: 0, certificado: 0, cesion: 0 };
        }
        
        seleccionarDocumento('pazysalvo');
    });
});

const DOC_TEMPLATES = {
    pazysalvo: {
        title: "Paz y Salvo",
        usesConsecutivo: true,
        prefix: 'PS',
        fields: [
            { id: 'vehiculo', label: 'Número Interno de Vehículo', type: 'number', onkeyup: 'buscarVehiculo(this.value)' },
            { id: 'placa', label: 'Placa del Vehículo', type: 'text' },
            { id: 'propietario', label: 'Nombre del Propietario', type: 'text' },
            { id: 'cedula', label: 'Cédula Propietario', type: 'text' }
        ],
        render: (data, consecutivo) => {
            const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            return `
                <div style="text-align:right; margin-bottom: 20px; font-size:10pt;">
                    <strong>Consecutivo: ALFA-PS-${consecutivo}</strong><br>
                    <strong>Ocaña, N.S. - ${fecha}</strong>
                </div>
                <div style="text-align:center; margin-bottom: 40px; margin-top: 40px;">
                    <h2 style="text-decoration: underline; font-size:13pt;">EL SUSCRITO GERENTE DE ALFA TRANSPORTES S.A.</h2>
                </div>
                <div style="margin-bottom: 20px; font-weight:bold;">
                    HACE CONSTAR:
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 40px;">
                    Que el señor(a) <strong>${data.propietario || '_______________________'}</strong>, identificado(a) con cédula de ciudadanía No. <strong>${data.cedula || '_______________'}</strong>, propietario(a) del vehículo clase Microbús, con placa <strong>${data.placa || '_______'}</strong> y número interno <strong>${data.vehiculo || '___'}</strong>, afiliado a esta empresa, a la fecha se encuentra a <strong>PAZ Y SALVO</strong> por todo concepto (Administración, Rodamiento, Seguros y Aportes Sociales).
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 60px;">
                    El presente certificado se expide a solicitud del interesado para los fines pertinentes que estime convenientes.
                </div>
                <div class="firma-block">
                    <!-- Se dejará el espacio en blanco si no hay imagen -->
                    <div class="firma-line"></div>
                    <strong>GERENTE</strong><br>
                    Alfa Transportes S.A.
                </div>
            `;
        }
    },
    oficio: {
        title: "Oficio General",
        usesConsecutivo: true,
        prefix: 'OF',
        fields: [
            { id: 'destinatario', label: 'Destinatario (Sr/Sra/Entidad)', type: 'text' },
            { id: 'cargo', label: 'Cargo Destinatario (Opcional)', type: 'text' },
            { id: 'asunto', label: 'Asunto', type: 'text' },
            { id: 'cuerpo', label: 'Cuerpo del Oficio', type: 'textarea', rows: 8 }
        ],
        render: (data, consecutivo) => {
            const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            return `
                <div style="text-align:right; margin-bottom: 30px; font-size:10pt;">
                    <strong>Oficio No. ALFA-OF-${consecutivo}</strong><br>
                    <strong>Ocaña, N.S. - ${fecha}</strong>
                </div>
                <div style="margin-bottom: 30px; line-height:1.4;">
                    Señores,<br>
                    <strong>${data.destinatario || '_______________________'}</strong><br>
                    ${data.cargo ? data.cargo + '<br>' : ''}
                    Ciudad.
                </div>
                <div style="margin-bottom: 30px;">
                    <strong>Asunto:</strong> ${data.asunto || '_______________________'}
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 40px; white-space: pre-wrap;">${data.cuerpo || 'Escriba el cuerpo del oficio en el panel lateral...'}</div>
                <div style="margin-bottom: 60px;">
                    Cordialmente,
                </div>
                <div class="firma-block">
                    <div class="firma-line"></div>
                    <strong>GERENCIA</strong><br>
                    Alfa Transportes S.A.
                </div>
            `;
        }
    },
    circular: {
        title: "Circular Informativa",
        usesConsecutivo: true,
        prefix: 'CIRC',
        fields: [
            { id: 'para', label: 'Dirigido A (Ej: Todos los Conductores)', type: 'text' },
            { id: 'asunto', label: 'Asunto', type: 'text' },
            { id: 'cuerpo', label: 'Cuerpo de la Circular', type: 'textarea', rows: 8 }
        ],
        render: (data, consecutivo) => {
            const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            return `
                <div style="text-align:right; margin-bottom: 30px; font-size:10pt;">
                    <strong>Ocaña, N.S. - ${fecha}</strong>
                </div>
                <div style="text-align:center; margin-bottom: 30px;">
                    <h2 style="font-size:14pt;">CIRCULAR INFORMATIVA No. ${consecutivo}</h2>
                </div>
                <div style="margin-bottom: 30px; line-height:1.6;">
                    <strong>PARA:</strong> ${data.para || '_______________________'}<br>
                    <strong>DE:</strong> GERENCIA ALFA TRANSPORTES S.A.<br>
                    <strong>ASUNTO:</strong> ${data.asunto || '_______________________'}
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 40px; white-space: pre-wrap;">${data.cuerpo || 'Escriba el cuerpo de la circular en el panel lateral...'}</div>
                <div class="firma-block">
                    <div class="firma-line"></div>
                    <strong>GERENCIA</strong><br>
                    Alfa Transportes S.A.
                </div>
            `;
        }
    },
    cesion: {
        title: "Derecho de Cesión",
        usesConsecutivo: false,
        fields: [
            { id: 'cedente', label: 'Nombre del Cedente (Vendedor)', type: 'text' },
            { id: 'cedenteCedula', label: 'Cédula del Cedente', type: 'number' },
            { id: 'cesionario', label: 'Nombre del Cesionario (Comprador)', type: 'text' },
            { id: 'cesionarioCedula', label: 'Cédula del Cesionario', type: 'number' },
            { id: 'vehiculo', label: 'Número de Vehículo (Interno)', type: 'number', onkeyup: 'buscarVehiculo(this.value)' },
            { id: 'placa', label: 'Placa', type: 'text' }
        ],
        render: (data) => {
            const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            return `
                <div style="text-align:right; margin-bottom: 30px; font-size:10pt;">
                    <strong>Ocaña, N.S. - ${fecha}</strong>
                </div>
                <div style="text-align:center; margin-bottom: 30px; margin-top: 40px;">
                    <h2 style="font-size:13pt; font-weight:bold;">DERECHO DE CESIÓN</h2>
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 80px; margin-top: 40px;">
                    <strong>${data.cedente || '_______________________'}</strong>, mayor de edad, domiciliado(a) y residenciado(a) en la ciudad de Ocaña – Norte de Santander, identificado(a) con la cédula de ciudadanía número <strong>${data.cedenteCedula || '_______________'}</strong>, cedo mi capacidad transportadora y mi vehículo tipo microbus colectivo urbano de placa <strong>${data.placa || '_______'}</strong>, Número interno <strong>${data.vehiculo || '___'}</strong>, afiliado a la Sociedad de Transportadores ALFA S.A. al señor(a) <strong>${data.cesionario || '_______________________'}</strong>, mayor de edad, domiciliado(a) y residenciado(a) en la ciudad de Ocaña, identificado(a) con la cédula de ciudadanía número <strong>${data.cesionarioCedula || '_______________'}</strong>.
                </div>
                <div style="display:flex; justify-content:space-between; margin-top:80px; margin-bottom: 80px;">
                    <div style="width:40%; text-align:left;">
                        <div style="border-top: 1px solid black; margin-bottom: 5px;"></div>
                        <strong>${data.cedente || '_____________________'}</strong><br>
                        C.C. ${data.cedenteCedula || '_______________'}<br>
                        Quien cede
                    </div>
                    <div style="width:40%; text-align:left;">
                        <div style="border-top: 1px solid black; margin-bottom: 5px;"></div>
                        <strong>${data.cesionario || '_____________________'}</strong><br>
                        C.C. ${data.cesionarioCedula || '_______________'}<br>
                        Quien recibe
                    </div>
                </div>
                <div style="text-align:left; margin-top: 60px;">
                    <div style="border-top: 1px solid black; margin-bottom: 5px; width:250px;"></div>
                    <strong>LUIS MANUEL ASCANIO CLARO</strong><br>
                    GERENTE<br>
                    ALFA TRANSPORTES S.A.
                </div>
            `;
        }
    },
    certificado: {
        title: "Certificado Laboral / Afiliación",
        usesConsecutivo: true,
        prefix: 'CERT',
        fields: [
            { id: 'conductor', label: 'Nombre del Conductor', type: 'text', onkeyup: 'buscarConductor(this.value)' },
            { id: 'cedula', label: 'Cédula', type: 'number' },
            { id: 'fechaIngreso', label: 'Fecha de Ingreso (Aprox)', type: 'date' },
            { id: 'vehiculo', label: 'Número de Vehículo Asignado', type: 'number' }
        ],
        render: (data, consecutivo) => {
            const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            let fechaIngresoStr = '______________';
            if(data.fechaIngreso) {
                fechaIngresoStr = new Date(data.fechaIngreso).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
            }
            
            return `
                <div style="text-align:right; margin-bottom: 20px; font-size:10pt;">
                    <strong>Certificado No. ALFA-CERT-${consecutivo}</strong><br>
                    <strong>Ocaña, N.S. - ${fecha}</strong>
                </div>
                <div style="text-align:center; margin-bottom: 40px; margin-top: 40px;">
                    <h2 style="text-decoration: underline; font-size:13pt;">EL SUSCRITO GERENTE DE ALFA TRANSPORTES S.A.</h2>
                </div>
                <div style="margin-bottom: 20px; font-weight:bold;">
                    CERTIFICA QUE:
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 40px;">
                    El señor(a) <strong>${data.conductor || '_______________________'}</strong>, identificado(a) con cédula de ciudadanía No. <strong>${data.cedula || '_______________'}</strong>, se encuentra vinculado(a) a esta empresa desempeñando el cargo de <strong>CONDUCTOR</strong> del vehículo de servicio público clase Microbús con número interno <strong>${data.vehiculo || '___'}</strong>.<br><br>
                    El mencionado conductor se encuentra prestando sus servicios a través de la afiliación de dicho vehículo desde el <strong>${fechaIngresoStr}</strong> hasta la fecha, demostrando durante este tiempo responsabilidad y cumplimiento en sus labores.
                </div>
                <div style="text-align: justify; line-height: 1.8; margin-bottom: 60px;">
                    Se expide el presente certificado a solicitud del interesado.
                </div>
                <div class="firma-block">
                    <div class="firma-line"></div>
                    <strong>GERENTE</strong><br>
                    Alfa Transportes S.A.
                </div>
            `;
        }
    },
    historial: {
        title: "Historial de Documentos Emitidos",
        fields: [],
        render: () => {
            let hist = DB.cache.documentos_generados || [];
            hist.sort((a,b) => b.timestamp - a.timestamp); // Mas recientes primero
            
            let filas = hist.map(h => {
                const f = new Date(h.timestamp).toLocaleString('es-CO');
                return `<tr style="border-bottom:1px solid #ddd;">
                    <td style="padding:8px;">${f}</td>
                    <td style="padding:8px;"><strong>${h.tipoDoc}</strong></td>
                    <td style="padding:8px;">${h.consecutivoStr || 'N/A'}</td>
                    <td style="padding:8px; font-size:0.8rem; color:#666;">${h.resumen || ''}</td>
                </tr>`;
            }).join('');
            
            if(hist.length === 0) filas = `<tr><td colspan="4" style="text-align:center; padding:20px;">No hay documentos generados.</td></tr>`;

            return `
                <div style="padding:20px;">
                    <h2 style="margin-bottom:20px; color:#333;">Historial de Emisiones</h2>
                    <table style="width:100%; text-align:left; border-collapse: collapse; font-size:10pt;">
                        <thead>
                            <tr style="background:#f5f5f5; border-bottom:2px solid #ccc;">
                                <th style="padding:8px;">Fecha</th>
                                <th style="padding:8px;">Tipo</th>
                                <th style="padding:8px;">Consecutivo</th>
                                <th style="padding:8px;">Detalles</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filas}
                        </tbody>
                    </table>
                </div>
            `;
        }
    }
};

let currentFormData = {};

function seleccionarDocumento(type) {
    currentDocType = type;
    
    // UI Update
    document.querySelectorAll('.doc-menu-btn').forEach(btn => btn.classList.remove('active'));
    event.currentTarget.classList.add('active');
    
    const template = DOC_TEMPLATES[type];
    document.getElementById('form-title').innerText = template.title;
    
    if(type === 'historial') {
        document.getElementById('form-fields').innerHTML = '<p style="color:var(--text-muted); font-size:0.85rem;">Aquí puedes consultar el registro inmodificable de todos los documentos oficiales generados por el sistema.</p>';
        document.getElementById('btn-generar').style.display = 'none';
        updatePreview();
        return;
    }

    document.getElementById('btn-generar').style.display = 'block';
    
    // Generar Formulario
    currentFormData = {};
    let formHtml = '';
    
    template.fields.forEach(f => {
        if(f.type === 'textarea') {
            formHtml += `
            <div class="doc-form-group">
                <label>${f.label}</label>
                <textarea id="field-${f.id}" rows="${f.rows||4}" oninput="updateFormData('${f.id}', this.value)"></textarea>
            </div>`;
        } else {
            const onkeyup = f.onkeyup ? `onkeyup="${f.onkeyup}"` : '';
            formHtml += `
            <div class="doc-form-group">
                <label>${f.label}</label>
                <input type="${f.type}" id="field-${f.id}" ${onkeyup} oninput="updateFormData('${f.id}', this.value)" />
            </div>`;
        }
    });
    
    document.getElementById('form-fields').innerHTML = formHtml;
    updatePreview();
}

function updateFormData(key, value) {
    currentFormData[key] = value;
    updatePreview();
}

function updatePreview() {
    const template = DOC_TEMPLATES[currentDocType];
    let nextNum = '...';
    
    if(template.usesConsecutivo && currentConsecutivoData) {
        // Previsualizar el número que sigue
        nextNum = String((currentConsecutivoData[currentDocType] || 0) + 1).padStart(3, '0');
    }

    const html = template.render(currentFormData, nextNum);
    document.getElementById('hoja-cuerpo').innerHTML = html;
}

// Helpers de Autocompletado
function buscarVehiculo(num) {
    if(!num || num.length < 1) return;
    const v = DB.cache.vehiculos.find(x => String(x.numInterno) === String(num));
    if(v) {
        if(document.getElementById('field-placa')) {
            document.getElementById('field-placa').value = v.placa || '';
            currentFormData['placa'] = v.placa || '';
        }
        
        // Buscar Propietario
        if(v.idPropietario && document.getElementById('field-propietario')) {
            const p = DB.cache.propietarios.find(x => x.id === v.idPropietario);
            if(p) {
                document.getElementById('field-propietario').value = p.nombre || '';
                currentFormData['propietario'] = p.nombre || '';
                
                if(document.getElementById('field-cedula')) {
                    document.getElementById('field-cedula').value = p.documento || '';
                    currentFormData['cedula'] = p.documento || '';
                }
            }
        }
        updatePreview();
    }
}

function buscarConductor(query) {
    if(!query || query.length < 3) return;
    const search = query.toLowerCase();
    const matches = DB.cache.conductores.filter(c => (c.nombre||'').toLowerCase().includes(search));
    
    if(matches.length === 1) {
        const c = matches[0];
        if(document.getElementById('field-cedula')) {
            document.getElementById('field-cedula').value = c.documento || '';
            currentFormData['cedula'] = c.documento || '';
        }
        updatePreview();
    }
}

async function imprimirYGuardar() {
    const template = DOC_TEMPLATES[currentDocType];
    
    // 1. Asignar Consecutivo Definitivo
    let consecutivoDefinitivo = null;
    let consecutivoStr = null;

    if(template.usesConsecutivo) {
        let currentVal = currentConsecutivoData[currentDocType] || 0;
        consecutivoDefinitivo = currentVal + 1;
        consecutivoStr = `ALFA-${template.prefix}-${String(consecutivoDefinitivo).padStart(3, '0')}`;
        
        // Renderizar por última vez con el consecutivo real
        document.getElementById('hoja-cuerpo').innerHTML = template.render(currentFormData, String(consecutivoDefinitivo).padStart(3, '0'));
    }

    // 2. Imprimir (La vista @media print se encarga de ocultar lo demás)
    window.print();
    
    // 3. Guardar en Base de Datos (Si imprimen y cancelan, igual se guarda como registro)
    try {
        if(template.usesConsecutivo) {
            currentConsecutivoData[currentDocType] = consecutivoDefinitivo;
            await DB.set('doc_consecutivos', 'consecutivos', currentConsecutivoData);
        }

        // Crear resumen para el historial
        let resumen = Object.values(currentFormData).join(' - ').substring(0, 100);

        await DB.add('documentos_generados', {
            tipoDoc: template.title,
            docId: currentDocType,
            consecutivo: consecutivoDefinitivo,
            consecutivoStr: consecutivoStr,
            formData: currentFormData,
            resumen: resumen,
            timestamp: Date.now(),
            generadoPor: 'admin' // TODO: Leer usuario activo si es necesario
        });
        
        console.log("Documento guardado en el historial.");
        
        // Limpiar formulario para el siguiente
        seleccionarDocumento(currentDocType);

    } catch(e) {
        console.error("Error guardando el documento en Firebase:", e);
    }
}
