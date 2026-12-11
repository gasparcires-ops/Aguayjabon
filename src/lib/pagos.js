// Retención que le descuentan al local según cómo cobra (posnet / QR).
// Si cambian las tasas, se modifican acá y se aplican a las ventas nuevas.
// Nota: "mercadopago" es la clave interna del medio QR (se mantiene para no romper ventas viejas).
export const RETENCIONES = { debito: 0.0314, credito: 0.0629, mercadopago: 0.01 };

// Porcentaje lindo: 0.0314 -> "3,14%", 0.01 -> "1%"
export const pctRetencion = (rate) => `${(rate * 100).toFixed(2).replace(/\.?0+$/, "").replace(".", ",")}%`;

// Dado lo que el local quiere RECIBIR (neto), devuelve cuánto hay que cobrarle al
// cliente para que, descontada la retención, llegue justo ese neto (redondeado hacia arriba al peso).
export function conRetencion(neto, metodo) {
  const rate = RETENCIONES[metodo] || 0;
  if (!rate || !(neto > 0)) return { rate: 0, total: neto, recargo: 0 };
  const total = Math.ceil(neto / (1 - rate));
  return { rate, total, recargo: total - neto };
}

// Lo que realmente le queda al local de una venta: en las ventas con retención
// ya incluida, el recargo se lo queda el posnet/QR y no es ingreso.
export const ingresoNeto = (s) => (s.retencion ? (s.total || 0) - (s.surchargeAmount || 0) : s.total || 0);
