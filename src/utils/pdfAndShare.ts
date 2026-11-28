import { jsPDF } from 'jspdf';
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

function obtenerCorreoEmpresaVisible(config: ConfiguracionEmpresa): string {
  if (config.smtpEmail && config.smtpEmail.includes('@')) {
    return config.smtpEmail.trim();
  }
  if (
    config.emailEmpresa &&
    config.emailEmpresa.includes('@') &&
    config.emailEmpresa !== 'ventas@electrovolt-demo.co'
  ) {
    return config.emailEmpresa.trim();
  }
  return '';
}

interface OpcionesEncabezadoPdf {
  bgRgb: [number, number, number];
  accentRgb: [number, number, number];
  cardBgRgb: [number, number, number];
  cardBorderRgb: [number, number, number];
  cardDividerRgb: [number, number, number];
  badgeTitleColor: [number, number, number];
  tituloDocumento: string;
  numeroDocumento: string;
  subtitulo1: string;
  subtitulo2?: string;
}

/**
 * Dibuja un encabezado A4 limpio con cálculo dinámico de saltos de línea (0 textos montados)
 * y devuelve la coordenada Y exacta donde debe iniciar el cuerpo del documento.
 */
function dibujarEncabezadoPdfCarta(
  doc: jsPDF,
  config: ConfiguracionEmpresa,
  logoDataUrl: string | null,
  opciones: OpcionesEncabezadoPdf
): number {
  const textStartX = logoDataUrl ? 48 : 14;
  const maxTextWidth = 132 - textStartX; // Hasta x=132 (deja margen limpio antes de la tarjeta en x=136)

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  const lineasNombre = doc
    .splitTextToSize((config.nombreComercial || 'ALMACÉN ELÉCTRICO').toUpperCase(), maxTextWidth)
    .slice(0, 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const lineasRegimen = config.regimen
    ? doc.splitTextToSize(config.regimen, maxTextWidth).slice(0, 2)
    : [];

  const ubicacionTexto = [config.direccion, config.ciudad].filter(Boolean).join('  •  ');
  const lineasUbicacion = ubicacionTexto
    ? doc.splitTextToSize(ubicacionTexto, maxTextWidth).slice(0, 2)
    : [];

  const correoVisible = obtenerCorreoEmpresaVisible(config);
  const lineaContacto = correoVisible
    ? `Tel: ${config.telefono}  •  ${correoVisible}`
    : `Tel / WhatsApp: ${config.telefono}`;
  const lineasContacto = doc.splitTextToSize(lineaContacto, maxTextWidth).slice(0, 2);

  // Calcular altura total requerida del bloque de texto izquierdo
  const altoBloqueTexto =
    lineasNombre.length * 5.0 +
    4.3 + // Línea de NIT
    lineasRegimen.length * 3.8 +
    lineasUbicacion.length * 3.8 +
    lineasContacto.length * 3.8;

  const headerHeight = Math.max(41, Math.ceil(altoBloqueTexto + 9));

  // Fondo principal del encabezado + franja inferior de acento
  doc.setFillColor(...opciones.bgRgb);
  doc.rect(0, 0, 210, headerHeight, 'F');
  doc.setFillColor(...opciones.accentRgb);
  doc.rect(0, headerHeight, 210, 1.3, 'F');

  // Logo centrado verticalmente a la izquierda
  if (logoDataUrl) {
    const logoBoxY = (headerHeight - 30) / 2;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, logoBoxY, 30, 30, 3, 3, 'F');
    doc.addImage(logoDataUrl, 'PNG', 15.5, logoBoxY + 1.5, 27, 27);
  }

  // Renderizado secuencial sin superposición (cursor curY)
  let curY = Math.max(9.5, (headerHeight - altoBloqueTexto) / 2 + 3.8);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  lineasNombre.forEach((linea: string) => {
    doc.text(linea, textStartX, curY);
    curY += 5.0;
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 230, 253); // sky-200
  doc.text(`NIT: ${config.nit}-${config.digitoVerificacion}`, textStartX, curY);
  curY += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(226, 232, 240); // slate-200
  lineasRegimen.forEach((linea: string) => {
    doc.text(linea, textStartX, curY);
    curY += 3.8;
  });

  lineasUbicacion.forEach((linea: string) => {
    doc.text(linea, textStartX, curY);
    curY += 3.8;
  });

  doc.setTextColor(255, 255, 255);
  lineasContacto.forEach((linea: string) => {
    doc.text(linea, textStartX, curY);
    curY += 3.8;
  });

  // Panel derecho integrado en tonos oscuros de la paleta (sin parche blanco)
  const cardH = opciones.subtitulo2 ? 32 : 30;
  const cardY = (headerHeight - cardH) / 2;
  doc.setFillColor(...opciones.cardBgRgb);
  doc.setDrawColor(...opciones.cardBorderRgb);
  doc.setLineWidth(0.4);
  doc.roundedRect(136, cardY, 60, cardH, 2.5, 2.5, 'FD');

  doc.setTextColor(...opciones.badgeTitleColor);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(opciones.tituloDocumento, 166, cardY + 7, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(opciones.numeroDocumento, 166, cardY + 15.2, { align: 'center' });

  doc.setDrawColor(...opciones.cardDividerRgb);
  doc.setLineWidth(0.25);
  doc.line(142, cardY + 18.2, 190, cardY + 18.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(226, 232, 240);
  doc.text(opciones.subtitulo1, 166, cardY + 23.2, { align: 'center' });

  if (opciones.subtitulo2) {
    doc.text(opciones.subtitulo2, 166, cardY + 28, { align: 'center' });
  }

  return headerHeight + 7.5;
}

/**
 * Genera documento PDF tamaño Carta (A4) limpio y organizado para Comprobante de Venta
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

  const startClienteY = dibujarEncabezadoPdfCarta(doc, config, logoDataUrl, {
    bgRgb: [8, 47, 73],
    accentRgb: [2, 132, 199],
    cardBgRgb: [12, 74, 110],
    cardBorderRgb: [14, 165, 233],
    cardDividerRgb: [3, 105, 161],
    badgeTitleColor: [125, 211, 252],
    tituloDocumento: 'COMPROBANTE DE VENTA',
    numeroDocumento: venta.numero,
    subtitulo1: `Fecha: ${venta.fecha}  •  ${venta.hora}`,
  });

  const esConsumidorFinal =
    venta.clienteTipoDoc === 'CONSUMIDOR_FINAL' ||
    venta.clienteDocumento === '222222222222' ||
    venta.clienteNombre?.toUpperCase() === 'CONSUMIDOR FINAL';

  const telContacto =
    esConsumidorFinal || !venta.clienteTelefono ? config.telefono : venta.clienteTelefono;
  const correoCliente = !esConsumidorFinal && venta.clienteEmail ? venta.clienteEmail : '';
  const contactoMostrar = correoCliente ? `${telContacto}  •  ${correoCliente}` : telContacto;
  const direccionMostrar = esConsumidorFinal
    ? 'Mostrador Principal'
    : venta.clienteDireccion || config.ciudad;

  const estadoTexto =
    venta.estado === 'ANULADA_TOTAL'
      ? 'ANULADO CON NOTA CRÉDITO'
      : venta.estado === 'ANULADA_PARCIAL'
      ? 'CON DEVOLUCIÓN PARCIAL'
      : 'PAGADO / ENTREGADO';

  // Tabla de datos del cliente con anchos exactos (28 + 68 + 34 + 52 = 182mm)
  autoTable(doc, {
    startY: startClienteY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 28, fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [8, 47, 73] },
      1: { cellWidth: 68 },
      2: { cellWidth: 34, fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [8, 47, 73] },
      3: { cellWidth: 52 },
    },
    body: [
      ['CLIENTE:', venta.clienteNombre, 'DOCUMENTO / NIT:', venta.clienteDocumento],
      ['TELÉFONO:', contactoMostrar, 'MEDIO DE PAGO:', venta.metodoPago],
      ['DIRECCIÓN:', direccionMostrar, 'ESTADO:', estadoTexto],
    ],
  });

  const startItemsY = (doc as any).lastAutoTable.finalY + 6;

  // Tabla de productos con cabeceras y celdas 100% alineadas (10 + 24 + 68 + 22 + 24 + 12 + 22 = 182mm)
  autoTable(doc, {
    startY: startItemsY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    head: [
      [
        { content: '#', styles: { halign: 'center' } },
        { content: 'Código', styles: { halign: 'left' } },
        { content: 'Descripción del Material', styles: { halign: 'left' } },
        { content: 'Cant.', styles: { halign: 'center' } },
        { content: 'Vr. Unitario', styles: { halign: 'right' } },
        { content: 'IVA', styles: { halign: 'center' } },
        { content: 'Subtotal', styles: { halign: 'right' } },
      ],
    ],
    body: venta.items.map((item, idx) => [
      String(idx + 1),
      item.codigo,
      item.nombre,
      `${item.cantidad} ${item.unidad}`,
      formatearPesos(item.precioUnitario),
      `${item.ivaPorcentaje}%`,
      formatearPesos(item.totalItem),
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.8, bottom: 2.8, left: 2.8, right: 2.8 },
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [8, 47, 73],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      lineColor: [8, 47, 73],
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 24, halign: 'left', fontStyle: 'bold', textColor: [8, 47, 73] },
      2: { cellWidth: 68, halign: 'left' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 12, halign: 'center', textColor: [71, 85, 105] },
      6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
    },
  });

  let finalY = (doc as any).lastAutoTable.finalY + 7;
  if (finalY + 42 > 274) {
    doc.addPage();
    finalY = 20;
  }

  const boxHeight = 38;

  // Recuadro izquierdo: Observaciones, garantía y firma (x=14, w=104 -> hasta x=118)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, finalY, 104, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(8, 47, 73);
  doc.text('OBSERVACIONES Y GARANTÍA:', 18, finalY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const textoObs = venta.notas
    ? venta.notas
    : 'Comprobante comercial de entrega de materiales eléctricos. Conserve este documento para cambios o garantías.';
  const lineasObs = doc.splitTextToSize(textoObs, 96).slice(0, 3);
  doc.text(lineasObs, 18, finalY + 12);

  doc.setDrawColor(148, 163, 184);
  doc.line(18, finalY + 30.5, 78, finalY + 30.5);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Recibí Conforme (Firma / C.C.)', 18, finalY + 35);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Ítems: ${venta.items.length}`, 114, finalY + 35, { align: 'right' });

  // Recuadro derecho: Resumen de Totales (x=122, w=74 -> hasta x=196 exacto)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.3);
  doc.roundedRect(122, finalY, 74, boxHeight, 2, 2, 'FD');

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.text('Subtotal Base:', 126, finalY + 7);
  doc.text(formatearPesos(venta.subtotalBase), 192, finalY + 7, { align: 'right' });

  doc.text('IVA Incluido:', 126, finalY + 13.5);
  doc.text(formatearPesos(venta.totalIva), 192, finalY + 13.5, { align: 'right' });

  // Franja destacada de Total a Pagar
  doc.setFillColor(8, 47, 73);
  doc.roundedRect(125, finalY + 17.2, 68, 10.5, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL A PAGAR:', 128, finalY + 24);
  doc.setFontSize(11);
  doc.text(formatearPesos(venta.totalPagar), 190, finalY + 24, { align: 'right' });

  if (venta.metodoPago === 'EFECTIVO') {
    const recibidoMostrar = venta.montoRecibido || venta.totalPagar;
    const cambioMostrar = venta.cambioDevuelta || 0;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Recibido: ${formatearPesos(recibidoMostrar)}`, 126, finalY + 34);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    doc.text(`Cambio: ${formatearPesos(cambioMostrar)}`, 192, finalY + 34, { align: 'right' });
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Pago confirmado por ${venta.metodoPago}`, 159, finalY + 34, { align: 'center' });
  }

  // Pie de página con línea divisoria limpia
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(14, 279, 196, 279);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(config.mensajePieFactura, 105, 284, { align: 'center', maxWidth: 180 });
  return doc;
}

export async function descargarFacturaPdfCarta(
  venta: Venta,
  config: ConfiguracionEmpresa
): Promise<void> {
  const doc = await crearComprobantePdfCartaDoc(venta, config);
  doc.save(`Comprobante_${venta.numero}.pdf`);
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

  const startClienteY = dibujarEncabezadoPdfCarta(doc, config, logoDataUrl, {
    bgRgb: [8, 47, 73],
    accentRgb: [234, 88, 12],
    cardBgRgb: [12, 74, 110],
    cardBorderRgb: [249, 115, 22],
    cardDividerRgb: [3, 105, 161],
    badgeTitleColor: [253, 186, 116],
    tituloDocumento: 'COTIZACIÓN COMERCIAL',
    numeroDocumento: cot.numero,
    subtitulo1: `Fecha: ${cot.fecha}`,
    subtitulo2: `Validez de oferta: ${cot.validezDias} días`,
  });

  const esConsumidorFinal =
    cot.clienteDocumento === '222222222222' ||
    cot.clienteNombre?.toUpperCase() === 'CONSUMIDOR FINAL';
  const telContacto = !esConsumidorFinal && cot.clienteTelefono ? cot.clienteTelefono : config.telefono;

  autoTable(doc, {
    startY: startClienteY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 28, fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [8, 47, 73] },
      1: { cellWidth: 68 },
      2: { cellWidth: 34, fillColor: [248, 250, 252], fontStyle: 'bold', textColor: [8, 47, 73] },
      3: { cellWidth: 52 },
    },
    body: [
      ['CLIENTE:', cot.clienteNombre, 'DOCUMENTO / NIT:', cot.clienteDocumento],
      ['TELÉFONO:', telContacto, 'VALIDEZ OFERTA:', `${cot.validezDias} días calendario`],
    ],
  });

  const startItemsY = (doc as any).lastAutoTable.finalY + 6;

  // Tabla alineada (10 + 24 + 80 + 22 + 24 + 22 = 182mm)
  autoTable(doc, {
    startY: startItemsY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    head: [
      [
        { content: '#', styles: { halign: 'center' } },
        { content: 'Código', styles: { halign: 'left' } },
        { content: 'Descripción del Material Cotizado', styles: { halign: 'left' } },
        { content: 'Cant.', styles: { halign: 'center' } },
        { content: 'Vr. Unitario', styles: { halign: 'right' } },
        { content: 'Subtotal', styles: { halign: 'right' } },
      ],
    ],
    body: cot.items.map((i, idx) => [
      String(idx + 1),
      i.codigo,
      i.nombre,
      `${i.cantidad} ${i.unidad}`,
      formatearPesos(i.precioUnitario),
      formatearPesos(i.totalItem),
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.8, bottom: 2.8, left: 2.8, right: 2.8 },
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [2, 132, 199],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      lineColor: [2, 132, 199],
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 24, halign: 'left', fontStyle: 'bold', textColor: [8, 47, 73] },
      2: { cellWidth: 80, halign: 'left' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
    },
  });

  let finalY = (doc as any).lastAutoTable.finalY + 7;
  if (finalY + 34 > 274) {
    doc.addPage();
    finalY = 20;
  }

  // Recuadro izquierdo de condiciones
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, finalY, 104, 28, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(8, 47, 73);
  doc.text('CONDICIONES DE LA COTIZACIÓN:', 18, finalY + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const textoCot = cot.notas
    ? cot.notas
    : `Precios sujetos a disponibilidad de inventario. Oferta válida por ${cot.validezDias} días.`;
  doc.text(doc.splitTextToSize(textoCot, 96).slice(0, 3), 18, finalY + 12);

  // Recuadro derecho de Total Cotizado (x=122, w=74 -> hasta x=196)
  doc.setFillColor(255, 247, 237);
  doc.setDrawColor(253, 186, 116);
  doc.roundedRect(122, finalY, 74, 28, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal Base:', 126, finalY + 7);
  doc.text(formatearPesos(cot.subtotalBase), 192, finalY + 7, { align: 'right' });
  doc.text('IVA Incluido:', 126, finalY + 13);
  doc.text(formatearPesos(cot.totalIva), 192, finalY + 13, { align: 'right' });

  doc.setFillColor(234, 88, 12);
  doc.roundedRect(125, finalY + 16, 68, 9.5, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL COTIZADO:', 128, finalY + 22.3);
  doc.setFontSize(10.5);
  doc.text(formatearPesos(cot.totalPagar), 190, finalY + 22.3, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(14, 279, 196, 279);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(config.mensajePieFactura, 105, 284, { align: 'center', maxWidth: 180 });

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

  const startClienteY = dibujarEncabezadoPdfCarta(doc, config, logoDataUrl, {
    bgRgb: [136, 19, 55],
    accentRgb: [225, 29, 72],
    cardBgRgb: [159, 18, 57],
    cardBorderRgb: [251, 113, 133],
    cardDividerRgb: [190, 18, 60],
    badgeTitleColor: [254, 205, 211],
    tituloDocumento: 'NOTA CRÉDITO',
    numeroDocumento: nota.numero,
    subtitulo1: `Aplica a: ${nota.ventaNumero}`,
    subtitulo2: `Fecha: ${nota.fecha}  •  ${nota.hora}`,
  });

  const destinoTexto =
    nota.destinoReembolso === 'EFECTIVO_CAJA'
      ? 'Efectivo devuelto en caja'
      : nota.destinoReembolso === 'SALDO_A_FAVOR'
      ? 'Saldo a favor del cliente'
      : 'Anulación de cuenta / crédito';

  autoTable(doc, {
    startY: startClienteY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 34, fillColor: [255, 241, 242], fontStyle: 'bold', textColor: [136, 19, 55] },
      1: { cellWidth: 62 },
      2: { cellWidth: 34, fillColor: [255, 241, 242], fontStyle: 'bold', textColor: [136, 19, 55] },
      3: { cellWidth: 52 },
    },
    body: [
      ['CLIENTE:', nota.clienteNombre, 'DOCUMENTO / NIT:', nota.clienteDocumento],
      ['MOTIVO:', { content: nota.motivoDescripcion, colSpan: 3 }],
      ['REEMBOLSO:', destinoTexto, 'OBSERVACIONES:', nota.observaciones || 'Ninguna'],
    ],
  });

  const startItemsY = (doc as any).lastAutoTable.finalY + 6;

  // Tabla alineada (10 + 24 + 78 + 24 + 22 + 24 = 182mm)
  autoTable(doc, {
    startY: startItemsY,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    head: [
      [
        { content: '#', styles: { halign: 'center' } },
        { content: 'Código', styles: { halign: 'left' } },
        { content: 'Material Eléctrico Devuelto', styles: { halign: 'left' } },
        { content: 'Cant. Dev.', styles: { halign: 'center' } },
        { content: 'Vr. Unitario', styles: { halign: 'right' } },
        { content: 'Subtotal', styles: { halign: 'right' } },
      ],
    ],
    body: nota.items.map((it, idx) => [
      String(idx + 1),
      it.codigo,
      it.nombre,
      `${it.cantidadDevuelta} ${it.unidad}`,
      formatearPesos(it.precioUnitario),
      `-${formatearPesos(it.totalItem)}`,
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2.8, bottom: 2.8, left: 2.8, right: 2.8 },
      textColor: [15, 23, 42],
      lineColor: [253, 205, 211],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [136, 19, 55],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      lineColor: [136, 19, 55],
    },
    alternateRowStyles: { fillColor: [255, 241, 242] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', textColor: [100, 116, 139] },
      1: { cellWidth: 24, halign: 'left', fontStyle: 'bold', textColor: [136, 19, 55] },
      2: { cellWidth: 78, halign: 'left' },
      3: { cellWidth: 24, halign: 'center' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
    },
  });

  let finalY = (doc as any).lastAutoTable.finalY + 7;
  if (finalY + 34 > 274) {
    doc.addPage();
    finalY = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, finalY, 104, 28, 2, 2, 'FD');
  doc.setDrawColor(148, 163, 184);
  doc.line(18, finalY + 19, 88, finalY + 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Firma del Cliente (Recibí Conforme)  /  C.C. o NIT', 18, finalY + 24);

  doc.setFillColor(255, 241, 242);
  doc.setDrawColor(251, 113, 133);
  doc.roundedRect(122, finalY, 74, 28, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal Base:', 126, finalY + 7);
  doc.text(formatearPesos(nota.subtotalBase), 192, finalY + 7, { align: 'right' });
  doc.text('IVA Devuelto:', 126, finalY + 13);
  doc.text(formatearPesos(nota.totalIva), 192, finalY + 13, { align: 'right' });

  doc.setFillColor(136, 19, 55);
  doc.roundedRect(125, finalY + 16, 68, 9.5, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL DEVUELTO:', 128, finalY + 22.3);
  doc.setFontSize(10.5);
  doc.text(`-${formatearPesos(nota.totalNota)}`, 190, finalY + 22.3, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(14, 279, 196, 279);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(config.mensajePieFactura, 105, 284, { align: 'center', maxWidth: 180 });

  doc.save(`NotaCredito_${nota.numero}.pdf`);
}
