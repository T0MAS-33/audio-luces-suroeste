import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ConfiguracionEmpresa, Cotizacion, NotaCredito, Venta } from '../types';

export function formatearPesos(valor: number): string {
  return `$${Math.round(valor || 0).toLocaleString('es-CO')}`;
}

let cachedLogoColorPng: string | null = null;
let cachedLogoTirillaKey = '';
let cachedLogoTirillaPng: string | null = null;

async function rasterizarSvgTextoAPngBase64(svgText: string, size = 400): Promise<string | null> {
  try {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(blobUrl);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          URL.revokeObjectURL(blobUrl);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          URL.revokeObjectURL(blobUrl);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(blobUrl);
        resolve(null);
      };
      img.src = blobUrl;
    });
  } catch {
    return null;
  }
}

export async function obtenerLogoBase64(): Promise<string | null> {
  if (cachedLogoColorPng) return cachedLogoColorPng;
  try {
    const res = await fetch('/logo-electro.svg');
    if (!res.ok) return null;
    const svgText = await res.text();
    cachedLogoColorPng = await rasterizarSvgTextoAPngBase64(svgText, 400);
    return cachedLogoColorPng;
  } catch {
    return null;
  }
}

export async function obtenerLogoTirillaBase64(
  config?: ConfiguracionEmpresa
): Promise<string | null> {
  const nombreRaw = (config?.nombreComercial || 'ELECTROVOLT').toUpperCase().trim();
  const telRaw = (config?.telefono || '300 555 0199').trim();
  const key = `${nombreRaw}|${telRaw}`;
  if (cachedLogoTirillaPng && cachedLogoTirillaKey === key) {
    return cachedLogoTirillaPng;
  }

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const palabras = nombreRaw.split(/\s+/);
  const linea1 = palabras.slice(0, 2).join(' ').slice(0, 18);
  const linea2 = palabras.slice(2).join(' ').slice(0, 24) || 'MATERIALES ELECTRICOS';
  const fontSizeL1 = linea1.length > 13 ? 19 : 24;

  const svgDinamico = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">
  <rect width="320" height="320" fill="#ffffff" />
  <circle cx="160" cy="160" r="148" fill="#ffffff" stroke="#000000" stroke-width="8" />
  <circle cx="160" cy="160" r="134" fill="none" stroke="#000000" stroke-width="2.5" stroke-dasharray="10 6" />
  <polygon points="174,40 118,112 156,112 142,162 202,92 164,92" fill="#000000" />
  <rect x="24" y="156" width="272" height="64" rx="8" fill="#000000" />
  <rect x="30" y="162" width="260" height="52" rx="5" fill="none" stroke="#ffffff" stroke-width="2.5" />
  <text x="160" y="186" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="${fontSizeL1}" letter-spacing="1" fill="#ffffff">${esc(linea1)}</text>
  <text x="160" y="206" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="12.5" letter-spacing="1.2" fill="#ffffff">${esc(linea2)}</text>
  <text x="160" y="256" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="23" letter-spacing="1" fill="#000000">${esc(telRaw)}</text>
  <text x="160" y="278" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="11.5" fill="#000000">ILUMINACION • CABLES • TABLEROS</text>
</svg>`;

  cachedLogoTirillaPng = await rasterizarSvgTextoAPngBase64(svgDinamico, 440);
  cachedLogoTirillaKey = key;
  return cachedLogoTirillaPng || obtenerLogoBase64();
}

/**
 * Genera documento PDF tamaño Carta (A4) limpio para Comprobante de Venta
 */
export async function crearComprobantePdfCartaDoc(
  venta: Venta,
  config: ConfiguracionEmpresa
): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logoDataUrl = await obtenerLogoBase64();

  // Encabezado Azul Tablero Industrial (#082f49)
  doc.setFillColor(8, 47, 73);
  doc.rect(0, 0, 210, 38, 'F');

  let textStartX = 14;
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 4, 30, 30, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', 15, 5, 28, 28);
    textStartX = 48;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(config.nombreComercial.toUpperCase(), textStartX, 12, { maxWidth: 84 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`NIT: ${config.nit}-${config.digitoVerificacion} | ${config.regimen}`, textStartX, 18.5, {
    maxWidth: 84,
  });
  const ubicacionEmpresa =
    config.departamento && config.departamento !== config.ciudad
      ? `${config.direccion} - ${config.ciudad} (${config.departamento})`
      : `${config.direccion} - ${config.ciudad}`;
  doc.text(ubicacionEmpresa, textStartX, 24, { maxWidth: 84 });
  doc.text(`Tel: ${config.telefono} | ${config.emailEmpresa}`, textStartX, 29.5, { maxWidth: 84 });

  // Recuadro derecho del comprobante
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(136, 5, 60, 28, 2, 2, 'F');
  doc.setTextColor(2, 132, 199); // sky-600
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('COMPROBANTE DE VENTA', 166, 12.5, { align: 'center' });

  doc.setTextColor(8, 47, 73);
  doc.setFontSize(13);
  doc.text(venta.numero, 166, 21, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Fecha: ${venta.fecha} ${venta.hora}`, 166, 28.5, { align: 'center' });

  const esConsumidorFinal =
    venta.clienteTipoDoc === 'CONSUMIDOR_FINAL' ||
    venta.clienteDocumento === '222222222222' ||
    venta.clienteNombre?.toUpperCase() === 'CONSUMIDOR FINAL';

  const telContacto =
    esConsumidorFinal || !venta.clienteTelefono
      ? config.telefono
      : venta.clienteTelefono;
  const emailContacto =
    esConsumidorFinal || !venta.clienteEmail
      ? config.emailEmpresa
      : venta.clienteEmail;

  autoTable(doc, {
    startY: 44,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.6, textColor: [15, 23, 42] },
    body: [
      [
        { content: 'CLIENTE:', styles: { fontStyle: 'bold' } },
        venta.clienteNombre,
        { content: 'DOCUMENTO / NIT:', styles: { fontStyle: 'bold' } },
        venta.clienteDocumento,
      ],
      [
        { content: 'CONTACTO:', styles: { fontStyle: 'bold' } },
        `${telContacto}  |  ${emailContacto}`,
        { content: 'MÉTODO DE PAGO:', styles: { fontStyle: 'bold' } },
        venta.metodoPago,
      ],
      [
        { content: 'DIRECCIÓN:', styles: { fontStyle: 'bold' } },
        venta.clienteDireccion || config.ciudad,
        { content: 'ESTADO:', styles: { fontStyle: 'bold' } },
        venta.estado === 'ANULADA_TOTAL'
          ? 'ANULADA CON NOTA CRÉDITO'
          : venta.estado === 'ANULADA_PARCIAL'
          ? 'CON DEVOLUCIÓN PARCIAL'
          : 'PAGADO / ENTREGADO',
      ],
    ],
  });

  const startItemsY = (doc as any).lastAutoTable.finalY + 6;

  autoTable(doc, {
    startY: startItemsY,
    margin: { left: 14, right: 14 },
    head: [['Código', 'Material Eléctrico / Descripción', 'Cant.', 'Vr. Unitario', 'IVA', 'Total']],
    body: venta.items.map((item) => [
      item.codigo,
      item.nombre,
      `${item.cantidad} ${item.unidad}`,
      formatearPesos(item.precioUnitario),
      `${item.ivaPorcentaje}%`,
      formatearPesos(item.totalItem),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    headStyles: { fillColor: [8, 47, 73], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [240, 249, 255] },
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'center' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = Math.min((doc as any).lastAutoTable.finalY + 8, 225);

  // Recuadro de Totales
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.roundedRect(124, finalY, 72, 36, 2, 2, 'FD');

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Subtotal Base:', 129, finalY + 8);
  doc.text(formatearPesos(venta.subtotalBase), 192, finalY + 8, { align: 'right' });

  doc.text('IVA Incluido:', 129, finalY + 15);
  doc.text(formatearPesos(venta.totalIva), 192, finalY + 15, { align: 'right' });

  doc.setDrawColor(186, 230, 253);
  doc.line(129, finalY + 18.5, 192, finalY + 18.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(8, 47, 73);
  doc.text('TOTAL A PAGAR:', 129, finalY + 25.5);
  doc.text(formatearPesos(venta.totalPagar), 192, finalY + 25.5, { align: 'right' });

  if (venta.metodoPago === 'EFECTIVO' && venta.montoRecibido) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Recibido: ${formatearPesos(venta.montoRecibido)}  |  Cambio: ${formatearPesos(
        venta.cambioDevuelta || 0
      )}`,
      192,
      finalY + 32.5,
      { align: 'right' }
    );
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    venta.notas
      ? `Observaciones: ${venta.notas}`
      : 'Comprobante comercial de entrega de materiales eléctricos.',
    14,
    finalY + 10,
    { maxWidth: 102 }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(config.mensajePieFactura, 105, 282, { align: 'center', maxWidth: 180 });
  return doc;
}

export async function descargarFacturaPdfCarta(
  venta: Venta,
  config: ConfiguracionEmpresa
): Promise<void> {
  const doc = await crearComprobantePdfCartaDoc(venta, config);
  doc.save(`${venta.numero}_${venta.clienteNombre.replace(/\s+/g, '_')}.pdf`);
}

export async function generarFacturaPdfCartaBase64(
  venta: Venta,
  config: ConfiguracionEmpresa
): Promise<string> {
  const doc = await crearComprobantePdfCartaDoc(venta, config);
  const dataUri = doc.output('datauristring');
  return dataUri.split(',')[1] || '';
}

/**
 * Imprime directamente la tirilla térmica POS calibrada a papel 80(72.1) x 297mm
 */
export async function imprimirTirillaPosDirecto(
  venta: Venta,
  config: ConfiguracionEmpresa
): Promise<void> {
  const logoDataUrl = await obtenerLogoTirillaBase64(config);

  const escapeHtml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const ubicacion =
    config.departamento && config.departamento !== config.ciudad
      ? `${config.direccion} - ${config.ciudad} (${config.departamento})`
      : `${config.direccion} - ${config.ciudad}`;

  const itemsHtml = venta.items
    .map(
      (item) => `
      <div class="item">
        <div class="item-name">${escapeHtml(`${item.cantidad} ${item.unidad} - ${item.nombre}`)}</div>
        <div class="row">
          <span class="muted">x ${escapeHtml(formatearPesos(item.precioUnitario))}</span>
          <span class="bold">${escapeHtml(formatearPesos(item.totalItem))}</span>
        </div>
      </div>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Tirilla ${escapeHtml(venta.numero)}</title>
  <style>
    @page { size: 72.1mm auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 72.1mm;
      max-width: 72.1mm;
      background: #fff;
      color: #000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      line-height: 1.3;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ticket { width: 68mm; margin: 0 auto; padding: 2.5mm 1mm 8mm 1mm; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .logo { display: block; width: 42mm; height: 42mm; object-fit: contain; margin: 0 auto 2.5mm auto; }
    .company { font-size: 12px; font-weight: 800; text-transform: uppercase; margin-bottom: 1mm; }
    .small { font-size: 9.5px; }
    .doc-title { font-size: 11px; font-weight: 800; margin: 2.5mm 0 1.5mm 0; text-transform: uppercase; }
    .divider { border-top: 1px dashed #000; margin: 2mm 0; }
    .row { display: flex; justify-content: space-between; gap: 2mm; }
    .item { margin-bottom: 1.8mm; }
    .item-name { font-weight: 600; word-break: break-word; }
    .muted { font-size: 9.5px; }
    .total-row { display: flex; justify-content: space-between; font-size: 13px; font-weight: 900; margin: 1.5mm 0; }
    .footer { text-align: center; font-size: 9.5px; margin-top: 3.5mm; }
  </style>
</head>
<body>
  <div class="ticket">
    ${logoDataUrl ? `<img class="logo" src="${logoDataUrl}" alt="Logo" />` : ''}
    <div class="center company">${escapeHtml(config.nombreComercial)}</div>
    <div class="center small">NIT: ${escapeHtml(config.nit)}-${escapeHtml(config.digitoVerificacion)}</div>
    <div class="center small">${escapeHtml(ubicacion)}</div>
    <div class="center small">Tel: ${escapeHtml(config.telefono)}</div>

    <div class="center doc-title">COMPROBANTE POS: ${escapeHtml(venta.numero)}</div>

    <div class="small">Fecha: ${escapeHtml(venta.fecha)} ${escapeHtml(venta.hora)}</div>
    <div class="small">Cliente: ${escapeHtml(venta.clienteNombre)}</div>
    <div class="small">Doc/NIT: ${escapeHtml(venta.clienteDocumento)}</div>
    <div class="small">Pago: ${escapeHtml(venta.metodoPago)}</div>

    <div class="divider"></div>
    <div class="row bold small">
      <span>CANT / MATERIAL</span>
      <span>TOTAL</span>
    </div>
    <div class="divider"></div>

    ${itemsHtml}

    <div class="divider"></div>

    <div class="total-row">
      <span>TOTAL:</span>
      <span>${escapeHtml(formatearPesos(venta.totalPagar))}</span>
    </div>

    ${
      venta.metodoPago === 'EFECTIVO' && venta.montoRecibido
        ? `<div class="row small"><span>Efectivo recibido:</span><span>${escapeHtml(formatearPesos(venta.montoRecibido))}</span></div>
           <div class="row small"><span>Cambio / Devuelta:</span><span>${escapeHtml(formatearPesos(venta.cambioDevuelta || 0))}</span></div>`
        : ''
    }

    <div class="footer">${escapeHtml(config.mensajePieFactura)}</div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  }, 250);
}

/**
 * Envía el archivo PDF del comprobante por WhatsApp:
 * 1. En dispositivos compatibles (celulares, tablets o navegadores con Web Share), comparte directamente el archivo PDF adjunto.
 * 2. En computador/WhatsApp Web, descarga el PDF oficial y abre el chat del cliente con un mensaje formal para adjuntarlo.
 */
export async function enviarFacturaPorWhatsApp(
  venta: Venta,
  config: ConfiguracionEmpresa,
  telefonoPersonalizado?: string
): Promise<{ metodo: 'share' | 'descarga_wa' }> {
  const esConsumidorFinal =
    venta.clienteTipoDoc === 'CONSUMIDOR_FINAL' ||
    venta.clienteDocumento === '222222222222' ||
    venta.clienteNombre?.toUpperCase() === 'CONSUMIDOR FINAL';

  const telefonoOrigen =
    telefonoPersonalizado?.trim() || (!esConsumidorFinal ? venta.clienteTelefono || '' : '');
  const telefonoBruto = telefonoOrigen.replace(/\D/g, '');
  const telefonoColombia =
    telefonoBruto.length === 10
      ? `57${telefonoBruto}`
      : telefonoBruto.startsWith('57')
      ? telefonoBruto
      : telefonoBruto;

  const doc = await crearComprobantePdfCartaDoc(venta, config);
  const nombreArchivo = `Comprobante_${venta.numero}.pdf`;
  const pdfBlob = doc.output('blob');
  const pdfFile = new File([pdfBlob], nombreArchivo, { type: 'application/pdf' });

  // 1. Envío nativo del archivo PDF mediante la API del sistema (Celulares, Tablets y navegadores compatibles)
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] })
  ) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: `Comprobante ${venta.numero}`,
        text: `Comprobante No. ${venta.numero} - ${config.nombreComercial}`,
      });
      return { metodo: 'share' };
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        return { metodo: 'share' };
      }
    }
  }

  // 2. En PC de escritorio: Descargamos el archivo PDF automáticamente
  doc.save(nombreArchivo);

  const textoMensaje = [
    `📄 *COMPROBANTE DE VENTA No. ${venta.numero}*`,
    `⚡ *${config.nombreComercial.toUpperCase()}*`,
    `NIT: ${config.nit}-${config.digitoVerificacion} | Tel: ${config.telefono}`,
    `--------------------------------`,
    `👤 *Cliente:* ${venta.clienteNombre} (${venta.clienteDocumento})`,
    `💳 *Pago:* ${venta.metodoPago}`,
    `💰 *TOTAL: ${formatearPesos(venta.totalPagar)}*`,
    `📅 *Fecha:* ${venta.fecha} ${venta.hora}`,
    `--------------------------------`,
    `📎 *Adjunto le compartimos su archivo PDF oficial.*`,
    `¡Muchas gracias por su compra!`,
  ].join('\n');

  const urlWa = telefonoColombia
    ? `https://wa.me/${telefonoColombia}?text=${encodeURIComponent(textoMensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(textoMensaje)}`;

  window.open(urlWa, '_blank', 'noopener,noreferrer');
  return { metodo: 'descarga_wa' };
}

/**
 * Genera el documento PDF de Cotización Comercial Eléctrica
 */
export async function crearCotizacionPdfDoc(
  cot: Cotizacion,
  config: ConfiguracionEmpresa
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoDataUrl = await obtenerLogoBase64();

  doc.setFillColor(8, 47, 73);
  doc.rect(0, 0, 210, 36, 'F');

  let textStartX = 14;
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(12, 4, 28, 28, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', 13, 5, 26, 26);
    textStartX = 44;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(config.nombreComercial.toUpperCase(), textStartX, 14, { maxWidth: 90 });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIT: ${config.nit}-${config.digitoVerificacion} | Tel: ${config.telefono}`, textStartX, 21);
  doc.text(`${config.direccion} - ${config.ciudad}`, textStartX, 26.5);

  doc.setFillColor(234, 88, 12); // orange-600 cobre
  doc.roundedRect(142, 6, 54, 24, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('COTIZACIÓN', 169, 13, { align: 'center' });
  doc.setFontSize(13);
  doc.text(cot.numero, 169, 20.5, { align: 'center' });
  doc.setFontSize(7.5);
  doc.text(`Validez: ${cot.validezDias} días`, 169, 26.5, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.text(`Cliente: ${cot.clienteNombre} (${cot.clienteDocumento})`, 14, 45);
  doc.text(`Fecha de Emisión: ${cot.fecha}`, 14, 51);

  autoTable(doc, {
    startY: 57,
    margin: { left: 14, right: 14 },
    head: [['Código', 'Material Eléctrico Cotizado', 'Cantidad', 'Precio Unit.', 'Subtotal']],
    body: cot.items.map((i) => [
      i.codigo,
      i.nombre,
      `${i.cantidad} ${i.unidad}`,
      formatearPesos(i.precioUnitario),
      formatearPesos(i.totalItem),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    headStyles: { fillColor: [2, 132, 199], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [240, 249, 255] },
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(8, 47, 73);
  doc.text(`TOTAL COTIZADO: ${formatearPesos(cot.totalPagar)}`, 196, finalY, { align: 'right' });

  return doc;
}

/**
 * Descarga PDF de Cotización Comercial Eléctrica
 */
export async function descargarCotizacionPdf(
  cot: Cotizacion,
  config: ConfiguracionEmpresa
): Promise<void> {
  const doc = await crearCotizacionPdfDoc(cot, config);
  doc.save(`Cotizacion_${cot.numero}.pdf`);
}

export async function enviarCotizacionPorWhatsApp(
  cot: Cotizacion,
  config: ConfiguracionEmpresa
): Promise<{ metodo: 'share' | 'descarga_wa' }> {
  const doc = await crearCotizacionPdfDoc(cot, config);
  const nombreArchivo = `Cotizacion_${cot.numero}.pdf`;
  const pdfBlob = doc.output('blob');
  const pdfFile = new File([pdfBlob], nombreArchivo, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [pdfFile] })
  ) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: `Cotización ${cot.numero}`,
        text: `Cotización No. ${cot.numero} - ${config.nombreComercial}`,
      });
      return { metodo: 'share' };
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        return { metodo: 'share' };
      }
    }
  }

  doc.save(nombreArchivo);

  const textoMensaje = [
    `📋 *COTIZACIÓN COMERCIAL No. ${cot.numero}*`,
    `⚡ *${config.nombreComercial.toUpperCase()}*`,
    `NIT: ${config.nit}-${config.digitoVerificacion} | Tel: ${config.telefono}`,
    `--------------------------------`,
    `👤 *Cliente:* ${cot.clienteNombre} (${cot.clienteDocumento})`,
    `📅 *Fecha:* ${cot.fecha} (Validez: ${cot.validezDias} días)`,
    `💰 *TOTAL COTIZADO: ${formatearPesos(cot.totalPagar)}*`,
    `--------------------------------`,
    `📎 *Adjunto le compartimos su cotización oficial en PDF.*`,
    `¡Quedamos atentos a su pedido!`,
  ].join('\n');

  const esConsumidorFinal =
    cot.clienteDocumento === '222222222222' ||
    cot.clienteNombre?.toUpperCase() === 'CONSUMIDOR FINAL';
  const telBruto = (!esConsumidorFinal ? cot.clienteTelefono || '' : '').replace(/\D/g, '');
  const telColombia =
    telBruto.length === 10 ? `57${telBruto}` : telBruto.startsWith('57') ? telBruto : telBruto;
  const urlWa = telColombia
    ? `https://wa.me/${telColombia}?text=${encodeURIComponent(textoMensaje)}`
    : `https://wa.me/?text=${encodeURIComponent(textoMensaje)}`;

  window.open(urlWa, '_blank', 'noopener,noreferrer');
  return { metodo: 'descarga_wa' };
}

/**
 * Imprime directamente la tirilla térmica POS de una Nota Crédito (80(72.1) x 297mm)
 */
export async function imprimirNotaCreditoPosDirecto(
  nota: NotaCredito,
  config: ConfiguracionEmpresa
): Promise<void> {
  const logoDataUrl = await obtenerLogoTirillaBase64(config);

  const escapeHtml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const ubicacion =
    config.departamento && config.departamento !== config.ciudad
      ? `${config.direccion} - ${config.ciudad} (${config.departamento})`
      : `${config.direccion} - ${config.ciudad}`;

  const itemsHtml = nota.items
    .map(
      (item) => `
      <div class="item">
        <div class="item-name">${escapeHtml(`${item.cantidadDevuelta} ${item.unidad} - ${item.nombre}`)}</div>
        <div class="row">
          <span class="muted">x ${escapeHtml(formatearPesos(item.precioUnitario))} (Devuelto)</span>
          <span class="bold">-${escapeHtml(formatearPesos(item.totalItem))}</span>
        </div>
      </div>`
    )
    .join('');

  const destinoTexto =
    nota.destinoReembolso === 'EFECTIVO_CAJA'
      ? 'Efectivo devuelto en caja'
      : nota.destinoReembolso === 'SALDO_A_FAVOR'
      ? 'Saldo a favor del cliente'
      : 'Anulación de cuenta / crédito';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Nota Crédito ${escapeHtml(nota.numero)}</title>
  <style>
    @page { size: 72.1mm auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 72.1mm;
      max-width: 72.1mm;
      background: #fff;
      color: #000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      line-height: 1.3;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ticket { width: 68mm; margin: 0 auto; padding: 2.5mm 1mm 8mm 1mm; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .logo { display: block; width: 42mm; height: 42mm; object-fit: contain; margin: 0 auto 2.5mm auto; }
    .company { font-size: 12px; font-weight: 800; text-transform: uppercase; margin-bottom: 1mm; }
    .small { font-size: 9.5px; }
    .doc-title {
      font-size: 12px;
      font-weight: 900;
      margin: 2mm 0 1mm 0;
      text-transform: uppercase;
      background: #000;
      color: #fff;
      padding: 1.5mm 0;
    }
    .divider { border-top: 1px dashed #000; margin: 2mm 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 1mm; }
    .item { margin-bottom: 1.8mm; }
    .item-name { font-weight: 600; word-break: break-word; }
    .muted { color: #333; font-size: 9.5px; }
    .total-box { border: 1.5px solid #000; padding: 2mm 1.5mm; margin: 2.5mm 0; }
    .total-row { display: flex; justify-content: space-between; font-size: 13px; font-weight: 900; }
    .footer { margin-top: 3mm; font-size: 9px; color: #333; }
    .signature { margin-top: 6mm; border-top: 1px solid #000; padding-top: 1mm; font-size: 9.5px; text-align: center; }
  </style>
</head>
<body>
  <div class="ticket">
    ${logoDataUrl ? `<img src="${logoDataUrl}" class="logo" alt="Logo" />` : ''}
    <div class="center company">${escapeHtml(config.nombreComercial)}</div>
    <div class="center small">NIT: ${escapeHtml(config.nit)}-${escapeHtml(config.digitoVerificacion)}</div>
    <div class="center small">${escapeHtml(ubicacion)}</div>
    <div class="center small">Tel: ${escapeHtml(config.telefono)}</div>

    <div class="center doc-title">NOTA CRÉDITO ${escapeHtml(nota.numero)}</div>
    <div class="center bold small" style="margin-bottom: 1.5mm;">APLICA A COMPROBANTE: ${escapeHtml(nota.ventaNumero)}</div>

    <div class="divider"></div>

    <div class="row"><span>Fecha:</span><span>${escapeHtml(nota.fecha)} ${escapeHtml(nota.hora)}</span></div>
    <div class="row"><span>Cliente:</span><span class="bold">${escapeHtml(nota.clienteNombre)}</span></div>
    <div class="row"><span>Doc/NIT:</span><span>${escapeHtml(nota.clienteDocumento)}</span></div>
    <div class="small" style="margin-top: 1mm;"><strong>Motivo:</strong> ${escapeHtml(nota.motivoDescripcion)}</div>
    ${nota.observaciones ? `<div class="small muted"><strong>Obs:</strong> ${escapeHtml(nota.observaciones)}</div>` : ''}

    <div class="divider"></div>
    <div class="row bold" style="font-size: 9.5px;">
      <span>MATERIAL DEVUELTO</span>
      <span>VALOR</span>
    </div>
    <div class="divider"></div>

    ${itemsHtml}

    <div class="divider"></div>

    <div class="total-box">
      <div class="total-row">
        <span>TOTAL DEVUELTO:</span>
        <span>${escapeHtml(formatearPesos(nota.totalNota))}</span>
      </div>
      <div class="small" style="margin-top: 1.5mm;"><strong>Destino:</strong> ${escapeHtml(destinoTexto)}</div>
    </div>

    <div class="signature">
      Firma del Cliente (Recibí Conforme)<br />
      C.C. / NIT: ____________________
    </div>

    <div class="center footer">
      Comprobante de devolución y ajuste de inventario.<br />
      ${escapeHtml(config.mensajePieFactura)}
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  }, 250);
}

/**
 * Descarga PDF tamaño Carta (A4) de una Nota Crédito
 */
export async function descargarNotaCreditoPdfCarta(
  nota: NotaCredito,
  config: ConfiguracionEmpresa
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoDataUrl = await obtenerLogoBase64();

  doc.setFillColor(136, 19, 55);
  doc.rect(0, 0, 210, 38, 'F');

  let textStartX = 14;
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 4, 30, 30, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', 15, 5, 28, 28);
    textStartX = 48;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(config.nombreComercial.toUpperCase(), textStartX, 12, { maxWidth: 84 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`NIT: ${config.nit}-${config.digitoVerificacion} | ${config.regimen}`, textStartX, 18.5, {
    maxWidth: 84,
  });
  doc.text(`${config.direccion} - ${config.ciudad}`, textStartX, 24, { maxWidth: 84 });
  doc.text(`Tel: ${config.telefono} | ${config.emailEmpresa}`, textStartX, 29.5, { maxWidth: 84 });

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(136, 5, 60, 28, 2, 2, 'F');
  doc.setTextColor(136, 19, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('NOTA CRÉDITO', 166, 12.5, { align: 'center' });
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.text(nota.numero, 166, 20.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Aplica a: ${nota.ventaNumero}`, 166, 26.5, { align: 'center' });
  doc.text(`Fecha: ${nota.fecha} ${nota.hora}`, 166, 31, { align: 'center' });

  const destinoTexto =
    nota.destinoReembolso === 'EFECTIVO_CAJA'
      ? 'Efectivo devuelto en caja'
      : nota.destinoReembolso === 'SALDO_A_FAVOR'
      ? 'Saldo a favor del cliente'
      : 'Anulación de cuenta / crédito';

  autoTable(doc, {
    startY: 44,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    body: [
      [
        { content: 'CLIENTE:', styles: { fontStyle: 'bold' } },
        nota.clienteNombre,
        { content: 'DOCUMENTO / NIT:', styles: { fontStyle: 'bold' } },
        nota.clienteDocumento,
      ],
      [
        { content: 'MOTIVO:', styles: { fontStyle: 'bold' } },
        { content: nota.motivoDescripcion, colSpan: 3 },
      ],
      [
        { content: 'DESTINO REEMBOLSO:', styles: { fontStyle: 'bold' } },
        destinoTexto,
        { content: 'OBSERVACIONES:', styles: { fontStyle: 'bold' } },
        nota.observaciones || 'Ninguna',
      ],
    ],
  });

  const startItemsY = (doc as any).lastAutoTable.finalY + 6;

  autoTable(doc, {
    startY: startItemsY,
    margin: { left: 14, right: 14 },
    head: [['Código', 'Material Eléctrico Devuelto', 'Cant. Devuelta', 'Vr. Unitario', 'Subtotal Devuelto']],
    body: nota.items.map((it) => [
      it.codigo,
      it.nombre,
      `${it.cantidadDevuelta} ${it.unidad}`,
      formatearPesos(it.precioUnitario),
      `-${formatearPesos(it.totalItem)}`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.8 },
    headStyles: { fillColor: [136, 19, 55], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [255, 241, 242] },
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = Math.min((doc as any).lastAutoTable.finalY + 8, 225);

  doc.setFillColor(255, 241, 242);
  doc.setDrawColor(251, 113, 133);
  doc.roundedRect(124, finalY, 72, 24, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(159, 18, 57);
  doc.text('TOTAL DEVUELTO:', 129, finalY + 14);
  doc.text(`-${formatearPesos(nota.totalNota)}`, 192, finalY + 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Firma del Cliente (Recibí Conforme): _________________________________', 14, finalY + 12);
  doc.text('C.C. / NIT: __________________________', 14, finalY + 20);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(config.mensajePieFactura, 105, 282, { align: 'center', maxWidth: 180 });

  doc.save(`${nota.numero}_${nota.ventaNumero}_${nota.clienteNombre.replace(/\s+/g, '_')}.pdf`);
}
