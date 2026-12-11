// Notificaciones y sugerencias: el sistema mira los números finos (ventas, stock, costos,
// precios) y avisa lo que en el día a día no se ve. Todo se calcula en el momento.
import { ingresoNeto } from "./pagos";

const DIA = 86400000;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MARGEN_MIN = 30;
const $ = (n) => "$" + Math.round(n || 0).toLocaleString("es-AR");
const pv = (p) => (p.enOferta && p.precioOferta > 0 ? p.precioOferta : p.price);
const margen = (precio, costo) => (costo > 0 && precio > 0 ? ((precio - costo) / costo) * 100 : null);

const TIPS = [
  "Poné a la altura de los ojos los productos que más ganancia te dejan: lo que se ve primero se vende primero.",
  "Un cartelito con el precio claro en cada producto vende más que un producto sin precio a la vista.",
  "Cuando alguien lleva detergente, ofrecele esponja o lavandina: los complementarios suben el ticket promedio sin esfuerzo.",
  "Los combos (por ejemplo 'kit limpieza de baño') hacen vender productos que solos se mueven poco.",
  "Revisá una vez por semana la pestaña Precios: un aumento de proveedor sin trasladar es plata que se escapa.",
  "Ofrecer retiro en el local en el catálogo evita costos de envío y trae gente que termina llevando algo más.",
  "Pedile el teléfono a los clientes que compran seguido: sirve para avisarles de ofertas y reposiciones por WhatsApp.",
  "Los productos con poco movimiento y mucho stock son plata dormida: una oferta chica los convierte en caja.",
];

export function calcularSugerencias({ sales = [], products = [], categories = [], cajaHistorial = [], ahora = new Date() }) {
  const t0 = ahora.getTime();
  const out = [];
  const add = (c) => out.push(c);
  const contable = (s) => !s.pending && !(s.origen === "catalogo" && !s.confirmado);
  const ventas = sales.filter(contable);
  const prod = {};
  products.forEach((p) => { prod[p.id] = p; });
  const costoItem = (i) => (i.cost != null ? i.cost : (prod[i.productId] && prod[i.productId].cost) || 0);

  // ---- estadísticas por producto (últimos 30 días y los 30 anteriores) ----
  const st = {};
  const get = (id) => (st[id] = st[id] || { u30: 0, uPrev: 0, gan30: 0, ing30: 0, ultima: 0 });
  ventas.forEach((s) => {
    const f = new Date(s.date).getTime();
    const edad = (t0 - f) / DIA;
    (s.items || []).forEach((i) => {
      const x = get(i.productId);
      if (f > x.ultima) x.ultima = f;
      if (edad <= 30) { x.u30 += i.qty; x.gan30 += (i.price - costoItem(i)) * i.qty; x.ing30 += i.price * i.qty; }
      else if (edad <= 60) x.uPrev += i.qty;
    });
  });
  const lista = (arr, n = 8) => arr.slice(0, n);
  const mas = (arr, n = 8) => (arr.length > n ? `y ${arr.length - n} más` : "");

  // 1. Vendiendo por debajo del costo
  const bajoCosto = products.filter((p) => p.cost > 0 && pv(p) > 0 && pv(p) < p.cost);
  if (bajoCosto.length) add({
    id: "bajoCosto", nivel: "urgente", titulo: `Vendés por debajo del costo (${bajoCosto.length} producto${bajoCosto.length !== 1 ? "s" : ""})`,
    texto: "Cada venta de estos productos te hace perder plata. Casi siempre es un error de tipeo en el precio.",
    items: lista(bajoCosto).map((p) => ({ id: p.id, label: p.name, detalle: `precio ${$(pv(p))} · costo ${$(p.cost)}` })), mas: mas(bajoCosto),
  });

  // 2. Se vendían bien y no hay stock / se acaba pronto
  const sinStockTop = products.filter((p) => p.stock <= 0 && get(p.id).u30 >= 3).sort((a, b) => get(b.id).u30 - get(a.id).u30);
  if (sinStockTop.length) add({
    id: "sinStockTop", nivel: "urgente", titulo: `Sin stock en productos que se vendían bien (${sinStockTop.length})`,
    texto: "Mientras no los repongas, estás perdiendo ventas seguras.",
    items: lista(sinStockTop).map((p) => ({ id: p.id, label: p.name, detalle: `vendiste ${get(p.id).u30} en 30 días` })), mas: mas(sinStockTop),
  });
  const seAcaba = products
    .filter((p) => p.stock > 0 && get(p.id).u30 >= 3)
    .map((p) => ({ p, dias: p.stock / (get(p.id).u30 / 30) }))
    .filter((x) => x.dias <= 7).sort((a, b) => a.dias - b.dias);
  if (seAcaba.length) add({
    id: "seAcaba", nivel: "urgente", titulo: `Se te acaba el stock de ${seAcaba.length} producto${seAcaba.length !== 1 ? "s" : ""} esta semana`,
    texto: "Al ritmo de ventas de los últimos 30 días, alcanza para menos de 7 días.",
    items: lista(seAcaba).map((x) => ({ id: x.p.id, label: x.p.name, detalle: `quedan ${x.p.stock} · alcanza ~${Math.max(1, Math.round(x.dias))} día${Math.round(x.dias) > 1 ? "s" : ""}` })), mas: mas(seAcaba),
  });

  // 3. Cobros pendientes viejos
  const pendViejos = sales.filter((s) => s.pending && t0 - new Date(s.date).getTime() > 3 * DIA);
  if (pendViejos.length) {
    const tot = pendViejos.reduce((a, s) => a + s.total, 0);
    add({
      id: "pendientes", nivel: "urgente", titulo: `${pendViejos.length} pedido${pendViejos.length !== 1 ? "s" : ""} sin cobrar hace más de 3 días (${$(tot)})`,
      texto: "Es mercadería que ya salió y todavía no entró como plata. Conviene reclamarla.",
      items: lista(pendViejos.sort((a, b) => new Date(a.date) - new Date(b.date))).map((s) => ({ label: s.cliente || `Pedido #${s.number}`, detalle: `${$(s.total)} · hace ${Math.floor((t0 - new Date(s.date).getTime()) / DIA)} días` })),
    });
  }
  const webSin = sales.filter((s) => s.origen === "catalogo" && !s.confirmado && t0 - new Date(s.date).getTime() > 2 * 3600000);
  if (webSin.length) add({
    id: "webSinConfirmar", nivel: "urgente", titulo: `${webSin.length} pedido${webSin.length !== 1 ? "s" : ""} del catálogo sin confirmar hace más de 2 horas`,
    texto: "Un cliente que no recibe respuesta rápido compra en otro lado. Confirmalos desde Historial.",
  });

  // 4. Precios que no acompañaron al costo
  const costoSubio = products.filter((p) => p.ultimoCosto > 0 && p.cost > 0 && p.ultimoCosto > p.cost * 1.03 && pv(p) > 0 && margen(pv(p), p.ultimoCosto) < MARGEN_MIN);
  if (costoSubio.length) add({
    id: "costoSubio", nivel: "oportunidad", titulo: `${costoSubio.length} producto${costoSubio.length !== 1 ? "s" : ""} con costo nuevo más alto y precio sin actualizar`,
    texto: `Con el último costo de compra, el margen quedó por debajo del ${MARGEN_MIN}%. Subir el precio ahora evita que la ganancia se vaya achicando.`,
    items: lista(costoSubio).map((p) => ({ id: p.id, label: p.name, detalle: `costo ${$(p.cost)} → ${$(p.ultimoCosto)} · margen con el costo nuevo ${margen(pv(p), p.ultimoCosto).toFixed(0)}%` })), mas: mas(costoSubio),
    accion: { tab: "precios", texto: "Ir a Precios" },
  });

  // 5. Venden mucho y dejan poco
  const conMov = products.map((p) => ({ p, s: get(p.id) })).filter((x) => x.s.u30 > 0);
  const umbral = conMov.length >= 8 ? [...conMov].sort((a, b) => b.s.u30 - a.s.u30)[Math.floor(conMov.length / 4)].s.u30 : Infinity;
  const muchoPoco = conMov.filter((x) => x.s.u30 >= umbral && x.s.u30 >= 5 && margen(pv(x.p), x.p.cost) !== null && margen(pv(x.p), x.p.cost) < MARGEN_MIN && margen(pv(x.p), x.p.cost) >= 0)
    .sort((a, b) => b.s.u30 - a.s.u30);
  if (muchoPoco.length) add({
    id: "muchoPoco", nivel: "oportunidad", titulo: "Productos que se mueven mucho pero te dejan poco",
    texto: "Como se venden seguido, un aumento chico en estos precios se nota bastante en la ganancia del mes.",
    items: lista(muchoPoco).map((x) => ({ id: x.p.id, label: x.p.name, detalle: `${x.s.u30} un. en 30 días · margen ${margen(pv(x.p), x.p.cost).toFixed(0)}%` })), mas: mas(muchoPoco),
    accion: { tab: "precios", texto: "Ir a Precios" },
  });

  // 6. Estrellas del mes
  const estrellas = conMov.filter((x) => x.s.gan30 > 0).sort((a, b) => b.s.gan30 - a.s.gan30).slice(0, 5);
  if (estrellas.length >= 3) add({
    id: "estrellas", nivel: "info", titulo: "Los que más ganancia te dejaron en los últimos 30 días",
    texto: "Son tu motor. Fijate que nunca les falte stock y ponelos bien a la vista.",
    items: estrellas.map((x) => ({ id: x.p.id, label: x.p.name, detalle: `${$(x.s.gan30)} de ganancia · ${x.s.u30} un.` })),
  });

  // 7. En alza / en baja
  const enAlza = conMov.filter((x) => x.s.u30 >= 5 && x.s.u30 >= x.s.uPrev * 1.5 && x.s.uPrev >= 1).sort((a, b) => b.s.u30 - a.s.u30);
  if (enAlza.length) add({
    id: "enAlza", nivel: "oportunidad", titulo: "Productos que están levantando ventas",
    texto: "Vendieron bastante más que el mes anterior. Aseguralos en stock y probá ofrecerlos junto a otros.",
    items: lista(enAlza, 6).map((x) => ({ id: x.p.id, label: x.p.name, detalle: `${x.s.uPrev} → ${x.s.u30} un.` })),
  });
  const enBaja = products.map((p) => ({ p, s: get(p.id) })).filter((x) => x.s.uPrev >= 5 && x.s.u30 <= x.s.uPrev * 0.5).sort((a, b) => b.s.uPrev - a.s.uPrev);
  if (enBaja.length) add({
    id: "enBaja", nivel: "info", titulo: "Productos que cayeron a la mitad o menos",
    texto: "Antes se vendían bien y este mes casi no. Puede ser estacionalidad, precio o que falte a la vista. Vale la pena revisar.",
    items: lista(enBaja, 6).map((x) => ({ id: x.p.id, label: x.p.name, detalle: `${x.s.uPrev} → ${x.s.u30} un.` })),
  });

  // 8. Plata dormida (stock sin movimiento)
  const parados = products.filter((p) => p.stock > 0 && p.cost > 0 && (!get(p.id).ultima || t0 - get(p.id).ultima > 60 * DIA))
    .map((p) => ({ p, cap: p.stock * p.cost })).sort((a, b) => b.cap - a.cap);
  if (parados.length) {
    const cap = parados.reduce((a, x) => a + x.cap, 0);
    add({
      id: "parados", nivel: "oportunidad", titulo: `${$(cap)} en mercadería sin moverse hace más de 60 días`,
      texto: "Es plata dormida. Probá una oferta, un combo con algo que se venda bien o directamente no los repongas.",
      items: lista(parados).map((x) => ({ id: x.p.id, label: x.p.name, detalle: `${x.p.stock} un. · ${$(x.cap)} a costo` })), mas: mas(parados),
    });
  }

  // 9. Días de la semana (últimas 8 semanas)
  const desde = t0 - 56 * DIA;
  const porDow = [0, 1, 2, 3, 4, 5, 6].map(() => ({ tot: 0, n: 0 }));
  ventas.forEach((s) => { const f = new Date(s.date); if (f.getTime() >= desde) { porDow[f.getDay()].tot += ingresoNeto(s); porDow[f.getDay()].n++; } });
  const nVentas8 = porDow.reduce((a, x) => a + x.n, 0);
  if (nVentas8 >= 30) {
    const prom = porDow.map((x, d) => ({ d, v: x.tot / 8 })).filter((x) => x.d !== 0 || porDow[0].n > 0);
    const orden = [...prom].sort((a, b) => b.v - a.v);
    const mejor = orden[0], peor = orden[orden.length - 1];
    if (mejor.v > 0 && peor.v < mejor.v * 0.6) add({
      id: "dias", nivel: "info", titulo: `Tu mejor día es el ${DIAS[mejor.d]} y el más flojo el ${DIAS[peor.d]}`,
      texto: `Los ${DIAS[mejor.d]} vendés ${$(mejor.v)} en promedio y los ${DIAS[peor.d]} ${$(peor.v)}. Una promo o un aviso por WhatsApp los ${DIAS[peor.d]} puede empujar ese día; los ${DIAS[mejor.d]} asegurate de tener todo repuesto.`,
    });
  }

  // 10. Combos: pares que se compran juntos
  const pares = {};
  ventas.filter((s) => t0 - new Date(s.date).getTime() <= 90 * DIA).forEach((s) => {
    const ids = [...new Set((s.items || []).map((i) => i.productId))].filter((id) => prod[id]);
    if (ids.length > 6) return;
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const k = [ids[a], ids[b]].sort().join("|");
      pares[k] = (pares[k] || 0) + 1;
    }
  });
  const topPares = Object.entries(pares).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (topPares.length) add({
    id: "combos", nivel: "oportunidad", titulo: "Se compran juntos: ideas de combos",
    texto: "Estos pares aparecen seguido en la misma compra. Un combo con un precio redondo, o tenerlos uno al lado del otro, vende más.",
    items: topPares.map(([k, n]) => { const [a, b] = k.split("|"); return { label: `${prod[a].name} + ${prod[b].name}`, detalle: `${n} veces en 90 días` }; }),
  });

  // 11. Descuentos
  const v30 = ventas.filter((s) => t0 - new Date(s.date).getTime() <= 30 * DIA);
  const desc = v30.reduce((a, s) => a + (s.discountAmount || 0), 0);
  const fact = v30.reduce((a, s) => a + (s.subtotal || 0), 0);
  if (fact > 0 && desc / fact > 0.04) add({
    id: "descuentos", nivel: "info", titulo: `Diste ${$(desc)} en descuentos este mes (${((desc / fact) * 100).toFixed(1)}% de lo facturado)`,
    texto: "Es bastante. Fijate si los descuentos se están usando como costumbre y no como excepción.",
  });

  // 12. Retención de posnet/QR
  const conRet = v30.filter((s) => s.retencion);
  if (conRet.length) {
    const ret = conRet.reduce((a, s) => a + (s.surchargeAmount || 0), 0);
    add({
      id: "retenciones", nivel: "info", titulo: `Este mes cobraste ${$(ret)} de retención de posnet/QR a tus clientes`,
      texto: `Fueron ${conRet.length} venta${conRet.length !== 1 ? "s" : ""} con débito, crédito o QR. Ese monto lo retiene el posnet/QR, así que a vos te llegó entero lo que vendiste. Sin ese cálculo, esa plata se habría fugado.`,
    });
  }

  // 13. Diferencias de caja
  const ult = (cajaHistorial || []).slice(0, 6);
  const dif = ult.reduce((a, c) => a + (c.diferencia || 0), 0);
  if (ult.length >= 3 && dif < -500) add({
    id: "caja", nivel: "urgente", titulo: `La caja viene faltando: ${$(-dif)} en los últimos ${ult.length} cierres`,
    texto: "Revisá vueltos, retiros sin anotar o ventas sin registrar. Una diferencia repetida suele tener una causa fija.",
  });

  // 14. Datos incompletos
  const sinCosto = products.filter((p) => !(p.cost > 0));
  const sinPrecio = products.filter((p) => !(p.price > 0));
  if (sinPrecio.length) add({
    id: "sinPrecio", nivel: "urgente", titulo: `${sinPrecio.length} producto${sinPrecio.length !== 1 ? "s" : ""} sin precio`,
    texto: "No se pueden vender bien ni aparecen con precio en el catálogo.",
    items: lista(sinPrecio).map((p) => ({ id: p.id, label: p.name, detalle: `stock ${p.stock}` })), mas: mas(sinPrecio),
  });
  if (sinCosto.length) add({
    id: "sinCosto", nivel: "info", titulo: `${sinCosto.length} producto${sinCosto.length !== 1 ? "s" : ""} sin costo cargado`,
    texto: "Sin el costo no puedo calcular la ganancia ni avisarte si vendés a pérdida.",
    items: lista(sinCosto).map((p) => ({ id: p.id, label: p.name, detalle: `precio ${$(p.price)}` })), mas: mas(sinCosto),
  });

  // 15. Tip del día (rota)
  const dia = Math.floor(t0 / DIA);
  add({ id: "tip" + dia, nivel: "tip", titulo: "Tip del día", texto: TIPS[dia % TIPS.length] });

  return out;
}
