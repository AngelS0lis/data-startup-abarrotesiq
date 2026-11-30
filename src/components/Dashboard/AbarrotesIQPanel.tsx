import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  Store,
  Sparkles,
  TrendingUp,
  Banknote,
  Calendar,
  Award,
  Layers,
  Calculator,
  Receipt
} from 'lucide-react';
import { DAILY_SALES_VS_EXPENSES } from '../../data/initialData';

const PROYECCION_PROVEEDORES = [
  { paso: 1, fecha: 'Día 1 (Sáb)', dia: 'Sábado', quincena: false, esperado: 2312, min_seguro: 1549, max_seguro: 3075 },
  { paso: 2, fecha: 'Día 2 (Dom)', dia: 'Domingo', quincena: false, esperado: 2586, min_seguro: 1820, max_seguro: 3353 },
  { paso: 3, fecha: 'Día 3 (Lun)', dia: 'Lunes', quincena: false, esperado: 2973, min_seguro: 2207, max_seguro: 3740 },
  { paso: 4, fecha: 'Día 4 (Mar)', dia: 'Martes', quincena: false, esperado: 2454, min_seguro: 1687, max_seguro: 3221 },
  { paso: 5, fecha: 'Día 5 (Mié)', dia: 'Miércoles', quincena: false, esperado: 2435, min_seguro: 1669, max_seguro: 3202 },
  { paso: 6, fecha: 'Día 6 (Jue)', dia: 'Jueves', quincena: true, esperado: 2487, min_seguro: 1721, max_seguro: 3254 },
  { paso: 7, fecha: 'Día 7 (Vie)', dia: 'Viernes', quincena: true, esperado: 2383, min_seguro: 1617, max_seguro: 3150 },
  { paso: 8, fecha: 'Día 8 (Sáb)', dia: 'Sábado', quincena: true, esperado: 2446, min_seguro: 1679, max_seguro: 3212 },
  { paso: 9, fecha: 'Día 9 (Dom)', dia: 'Domingo', quincena: true, esperado: 2596, min_seguro: 1829, max_seguro: 3363 },
  { paso: 10, fecha: 'Día 10 (Lun)', dia: 'Lunes', quincena: true, esperado: 3019, min_seguro: 2252, max_seguro: 3785 },
  { paso: 11, fecha: 'Día 11 (Mar)', dia: 'Martes', quincena: false, esperado: 2536, min_seguro: 1769, max_seguro: 3302 },
  { paso: 12, fecha: 'Día 12 (Mié)', dia: 'Miércoles', quincena: false, esperado: 2486, min_seguro: 1720, max_seguro: 3253 },
  { paso: 13, fecha: 'Día 13 (Jue)', dia: 'Jueves', quincena: false, esperado: 2488, min_seguro: 1721, max_seguro: 3254 },
  { paso: 14, fecha: 'Día 14 (Vie)', dia: 'Viernes', quincena: false, esperado: 2475, min_seguro: 1709, max_seguro: 3242 },
  { paso: 15, fecha: 'Día 15 (Sáb)', dia: 'Sábado', quincena: false, esperado: 2482, min_seguro: 1715, max_seguro: 3249 },
  { paso: 16, fecha: 'Día 16 (Dom)', dia: 'Domingo', quincena: false, esperado: 2599, min_seguro: 1833, max_seguro: 3366 },
  { paso: 17, fecha: 'Día 17 (Lun)', dia: 'Lunes', quincena: false, esperado: 2998, min_seguro: 2232, max_seguro: 3765 },
  { paso: 18, fecha: 'Día 18 (Mar)', dia: 'Martes', quincena: false, esperado: 2512, min_seguro: 1746, max_seguro: 3279 },
  { paso: 19, fecha: 'Día 19 (Mié)', dia: 'Miércoles', quincena: false, esperado: 2479, min_seguro: 1712, max_seguro: 3246 },
  { paso: 20, fecha: 'Día 20 (Jue)', dia: 'Jueves', quincena: false, esperado: 2481, min_seguro: 1715, max_seguro: 3248 },
  { paso: 21, fecha: 'Día 21 (Vie)', dia: 'Viernes', quincena: false, esperado: 2474, min_seguro: 1707, max_seguro: 3240 },
  { paso: 22, fecha: 'Día 22 (Sáb)', dia: 'Sábado', quincena: true, esperado: 2530, min_seguro: 1763, max_seguro: 3296 },
  { paso: 23, fecha: 'Día 23 (Dom)', dia: 'Domingo', quincena: true, esperado: 2635, min_seguro: 1869, max_seguro: 3402 },
  { paso: 24, fecha: 'Día 24 (Lun)', dia: 'Lunes', quincena: true, esperado: 3032, min_seguro: 2265, max_seguro: 3799 },
  { paso: 25, fecha: 'Día 25 (Mar)', dia: 'Martes', quincena: false, esperado: 2541, min_seguro: 1775, max_seguro: 3308 },
  { paso: 26, fecha: 'Día 26 (Mié)', dia: 'Miércoles', quincena: false, esperado: 2490, min_seguro: 1724, max_seguro: 3257 },
  { paso: 27, fecha: 'Día 27 (Jue)', dia: 'Jueves', quincena: false, esperado: 2488, min_seguro: 1722, max_seguro: 3255 },
  { paso: 28, fecha: 'Día 28 (Vie)', dia: 'Viernes', quincena: false, esperado: 2479, min_seguro: 1712, max_seguro: 3246 },
  { paso: 29, fecha: 'Día 29 (Sáb)', dia: 'Sábado', quincena: false, esperado: 2486, min_seguro: 1719, max_seguro: 3253 },
  { paso: 30, fecha: 'Día 30 (Dom)', dia: 'Domingo', quincena: false, esperado: 2602, min_seguro: 1836, max_seguro: 3369 }
];

const PRINCIPALES_PROVEEDORES = [
  { insumo: 'Bolillo', monto: 62443, entregas: 100, promedio_pago: 624, porcentaje: '19.0%' },
  { insumo: 'Tortillas Mirador', monto: 61096, entregas: 118, promedio_pago: 518, porcentaje: '18.6%' },
  { insumo: 'Pan', monto: 43110, entregas: 151, promedio_pago: 285, porcentaje: '13.1%' },
  { insumo: 'Verdura', monto: 17465, entregas: 69, promedio_pago: 253, porcentaje: '5.3%' },
  { insumo: 'Tortillas Sagrado C.', monto: 14777, entregas: 111, promedio_pago: 133, porcentaje: '4.5%' },
  { insumo: 'Frijoles Santa Amalia', monto: 10930, entregas: 118, promedio_pago: 93, porcentaje: '3.3%' },
  { insumo: 'Agua Real', monto: 10287, entregas: 45, promedio_pago: 229, porcentaje: '3.1%' },
  { insumo: 'Frijoles El Pato', monto: 8960, entregas: 99, promedio_pago: 91, porcentaje: '2.7%' },
  { insumo: 'Frijoles Claudia', monto: 7117, entregas: 111, promedio_pago: 64, porcentaje: '2.2%' },
  { insumo: 'Tamal', monto: 5936, entregas: 91, promedio_pago: 65, porcentaje: '1.8%' }
];

const RANGOS_DE_PAGO = [
  { rango: 'Hasta $120', entregas: 742 },
  { rango: '$121 a $230', entregas: 318 },
  { rango: '$231 a $340', entregas: 182 },
  { rango: '$341 a $450', entregas: 74 },
  { rango: '$451 a $560', entregas: 134 },
  { rango: '$561 a $670', entregas: 71 },
  { rango: 'Más de $670', entregas: 47 }
];

const GASTO_POR_DIA_SEMANA = [
  { dia: 'Lunes', gasto_total: 2985, bolillo: 729, tortilla: 522 },
  { dia: 'Martes', gasto_total: 2540, bolillo: 615, tortilla: 518 },
  { dia: 'Miércoles', gasto_total: 2380, bolillo: 510, tortilla: 515 },
  { dia: 'Jueves', gasto_total: 2410, bolillo: 518, tortilla: 518 },
  { dia: 'Viernes', gasto_total: 2510, bolillo: 622, tortilla: 520 },
  { dia: 'Sábado', gasto_total: 2890, bolillo: 655, tortilla: 530 }
];

const PRONOSTICO_VENTAS_SEMANA = [
  { dia: 'Sábado', venta_esperada: 6532, rango_min: 5985, rango_max: 7079, gasto_esperado: 2312 },
  { dia: 'Domingo', venta_esperada: 6280, rango_min: 5733, rango_max: 6827, gasto_esperado: 2586 },
  { dia: 'Lunes', venta_esperada: 5620, rango_min: 5073, rango_max: 6167, gasto_esperado: 2973 },
  { dia: 'Martes', venta_esperada: 5585, rango_min: 5038, rango_max: 6132, gasto_esperado: 2454 },
  { dia: 'Miércoles', venta_esperada: 5710, rango_min: 5163, rango_max: 6257, gasto_esperado: 2435 },
  { dia: 'Jueves', venta_esperada: 5890, rango_min: 5343, rango_max: 6437, gasto_esperado: 2487 },
  { dia: 'Viernes', venta_esperada: 6195, rango_min: 5648, rango_max: 6742, gasto_esperado: 2383 }
];

export const AbarrotesIQPanel: React.FC = () => {
  const [modoVista, setModoVista] = useState<'simple' | 'profundo'>('simple');
  const [seccionProfunda, setSeccionProfunda] = useState<'proveedores' | 'dias' | 'planeacion'>('proveedores');
  const [horizonteDias, setHorizonteDias] = useState<number>(14);

  // Calculadora de pagos a repartidor
  const [insumoPreset, setInsumoPreset] = useState<string>('bolillo');
  const [unidadesSim, setUnidadesSim] = useState<number>(95);
  const [precioSim, setPrecioSim] = useState<number>(7);

  const handleSelectPreset = (key: string) => {
    setInsumoPreset(key);
    const presets: Record<string, { u: number; p: number }> = {
      bolillo: { u: 95, p: 7 },
      tortillas_mirador: { u: 36, p: 14 },
      pan: { u: 33, p: 9 },
      tamal: { u: 5, p: 14 },
      frijoles: { u: 5, p: 20 },
      masa: { u: 3, p: 14 },
      lala: { u: 24, p: 24 },
      agua_real: { u: 15, p: 17 }
    };
    if (presets[key]) {
      setUnidadesSim(presets[key].u);
      setPrecioSim(presets[key].p);
    }
  };

  const datosPronostico = useMemo(() => {
    return PROYECCION_PROVEEDORES.slice(0, horizonteDias);
  }, [horizonteDias]);

  const totalEfectivoHorizonte = useMemo(() => {
    return datosPronostico.reduce((acc, d) => acc + d.esperado, 0);
  }, [datosPronostico]);

  // Últimos 30 días registrados para comparativa Ventas vs Gastos
  const ultimos30Comparativa = useMemo(() => {
    return DAILY_SALES_VS_EXPENSES.slice(-30).map((d) => ({
      fecha: d.fecha_mx.slice(0, 5),
      ventas: d.ventas,
      gastos: d.gastos,
      ganancia: d.ganancia_neta
    }));
  }, []);

  const resumenGlobal = useMemo(() => {
    const totalVentas = DAILY_SALES_VS_EXPENSES.reduce((acc, d) => acc + d.ventas, 0);
    const totalGastos = DAILY_SALES_VS_EXPENSES.reduce((acc, d) => acc + d.gastos, 0);
    const gananciaTotal = totalVentas - totalGastos;
    const dias = DAILY_SALES_VS_EXPENSES.length || 1;
    return {
      totalVentas,
      totalGastos,
      gananciaTotal,
      promVentaDia: totalVentas / dias,
      promGastoDia: totalGastos / dias,
      promGananciaDia: gananciaTotal / dias
    };
  }, []);

  const montoSimulado = unidadesSim * precioSim;
  const esPagoFuerte = montoSimulado > 300;

  const fmtMXN = (val: number) =>
    `$${val.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-5">
      {/* Encabezado del Control del Negocio: Vista Simple vs Análisis a Fondo */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white rounded-2xl p-4 sm:p-5 shadow-md border border-emerald-500/20 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 text-emerald-300">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
              Control de Caja y Proveedores · Abarrotes IQ
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Seguimiento práctico de ganancias, pagos a repartidores y planeación de efectivo en mostrador
            </p>
          </div>
        </div>

        {/* Selector: Vista Simple vs Análisis a Fondo */}
        <div className="flex items-center gap-1.5 bg-slate-950/70 p-1.5 rounded-xl border border-slate-700 self-stretch sm:self-auto">
          <button
            type="button"
            onClick={() => setModoVista('simple')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              modoVista === 'simple'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Vista Simple</span>
          </button>
          <button
            type="button"
            onClick={() => setModoVista('profundo')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              modoVista === 'profundo'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Análisis a Fondo</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          VISTA SIMPLE: RESUMEN DIRECTO PARA EL DÍA A DÍA DE LA TIENDA
         ===================================================================== */}
      {modoVista === 'simple' && (
        <div className="space-y-5">
          {/* 4 Tarjetas Claras */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white p-4 rounded-2xl border-2 border-emerald-500/40 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-800 mb-1">
                <span>💵 APARTAR PARA REPARTIDORES</span>
                <Banknote className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-slate-900 font-mono">
                {fmtMXN(resumenGlobal.promGastoDia)}
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Promedio diario de pagos (en lunes conviene apartar <strong>$2,970 MXN</strong>).
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
                <span>🥖 PROVEEDOR DE MAYOR GASTO</span>
                <Award className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">
                Bolillo ($624/día)
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Seguido de <strong>Tortillas Mirador ($518/día)</strong> y <strong>Pan ($285/día)</strong>.
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
                <span>📅 DÍAS CON MÁS PAGOS</span>
                <Calendar className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-black text-slate-900">
                Lunes y Quincenas
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Los lunes sube el pedido de pan y en días 15 y 30 se juntan varios proveedores.
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
                <span>📈 GANANCIA LIBRE PROMEDIO</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 font-mono">
                {fmtMXN(resumenGlobal.promGananciaDia)}
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Lo que queda libre por día tras descontar pagos a proveedores.
              </p>
            </div>
          </div>

          {/* Gráfica de Dinero a Separar + Semáforo Calculadora */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    💵 Efectivo sugerido para pagar a proveedores
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dinero estimado por día para recibir mercancía sin tocar el cambio de la caja
                  </p>
                </div>
                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
                  {[7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setHorizonteDias(d)}
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-all ${
                        horizonteDias === d
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {d} días
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={datosPronostico} margin={{ top: 10, right: 15, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="fecha" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      formatter={(val: number, name: string) => [fmtMXN(val), name]}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Area
                      type="monotone"
                      dataKey="max_seguro"
                      name="Colchón máximo recomendado"
                      stroke="none"
                      fill="#bae6fd"
                      fillOpacity={0.55}
                    />
                    <Line
                      type="monotone"
                      dataKey="esperado"
                      name="Pago diario esperado"
                      stroke="#0284c7"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#0284c7' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="min_seguro"
                      name="Mínimo habitual"
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 flex items-center justify-between">
                <span>
                  📌 <strong>Total estimado para cubrir {horizonteDias} días de proveedores:</strong>
                </span>
                <span className="text-sm font-black font-mono text-sky-900">
                  {fmtMXN(totalEfectivoHorizonte)}
                </span>
              </div>
            </div>

            {/* Calculadora rápida para cuando llega el repartidor */}
            <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-base font-black text-slate-900">
                    🚦 ¿De dónde le pago al repartidor?
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Calcula rápido la cuenta del proveedor y revisa si conviene pagarla del cajón o del sobre apartado.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Proveedor frecuente:
                  </label>
                  <select
                    value={insumoPreset}
                    onChange={(e) => handleSelectPreset(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-slate-50"
                  >
                    <option value="bolillo">🥖 Bolillo ($7.00 costo · 95 piezas)</option>
                    <option value="tortillas_mirador">🫓 Tortillas Mirador 1/2 kg ($14.00 · 36 piezas)</option>
                    <option value="pan">🥐 Pan ($9.00 costo · 33 piezas)</option>
                    <option value="lala">🥛 Lala ($24.00 costo · 24 piezas)</option>
                    <option value="agua_real">💧 Garrafón Agua Real ($17.00 · 15 garrafones)</option>
                    <option value="frijoles">🫘 Frijoles en Vaso ($20.00 · 5 vasos)</option>
                    <option value="tamal">🫔 Tamal ($14.00 · 5 piezas)</option>
                    <option value="masa">🌽 Masa ($14.00 · 3 kg)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Cantidad recibida:
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={unidadesSim}
                    onChange={(e) => setUnidadesSim(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Costo por unidad ($):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={precioSim}
                    onChange={(e) => setPrecioSim(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold font-mono"
                  />
                </div>
              </div>

              <div
                className={`p-4 rounded-2xl border-2 transition-all ${
                  esPagoFuerte
                    ? 'bg-rose-50 border-rose-400 text-rose-950'
                    : 'bg-emerald-50 border-emerald-400 text-emerald-950'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wide">
                    {esPagoFuerte ? '🔴 USAR SOBRE DE PROVEEDORES' : '🟢 PAGAR DE LA CAJA CHICA'}
                  </span>
                  <span className="text-lg font-black font-mono">
                    {fmtMXN(montoSimulado)}
                  </span>
                </div>
                <p className="text-xs mt-1.5 font-medium">
                  {esPagoFuerte
                    ? 'Es un cobro mayor a $300. Págalo con el dinero apartado para proveedores para no dejar la caja sin cambio.'
                    : 'Es un cobro menor o igual a $300. Se puede cubrir sin problema con el efectivo normal del mostrador.'}
                </p>
              </div>
            </div>
          </div>

          {/* Recomendaciones prácticas de tienda */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-base font-black text-slate-900">
              💡 Recomendaciones prácticas para cuidar el efectivo y evitar merma
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                <div className="font-black text-emerald-950">
                  1. Apartado especial de sábado para el lunes
                </div>
                <p className="text-emerald-900">
                  Los lunes el pedido de Bolillo sube alrededor de <strong>$729</strong> y coincide con Tortillas Mirador y Pan. Dejar separados <strong>$1,900</strong> desde el sábado evita empezar la semana sin cambio.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                <div className="font-black text-amber-950">
                  2. Acomodar abarrotes empaquetados antes de quincena
                </div>
                <p className="text-amber-900">
                  En días <strong>15 y 30</strong> se juntan los cobros del producto fresco del día con galletas, cereales y refrescos. Recibir empaquetados un par de días antes mantiene desahogada la caja.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs space-y-1">
                <div className="font-black text-sky-950">
                  3. Ajustar el pedido de Bolillo a mitad de semana
                </div>
                <p className="text-sky-900">
                  Miércoles y jueves baja el movimiento de pan. Pedir <strong>105 bolillos en lunes</strong>, <strong>90 en martes/viernes/sábado</strong> y <strong>75 en miércoles/jueves</strong> evita que se quede pan duro.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ANÁLISIS A FONDO: DETALLE COMPLETO EXPLICADO EN PALABRAS CLARAS
         ===================================================================== */}
      {modoVista === 'profundo' && (
        <div className="space-y-5">
          {/* Pestañas del Análisis a Fondo */}
          <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSeccionProfunda('proveedores')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  seccionProfunda === 'proveedores'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                🚚 ¿En qué proveedores se va más dinero?
              </button>
              <button
                type="button"
                onClick={() => setSeccionProfunda('dias')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  seccionProfunda === 'dias'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                📅 Ventas vs. Gastos por Día
              </button>
              <button
                type="button"
                onClick={() => setSeccionProfunda('planeacion')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  seccionProfunda === 'planeacion'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                📋 Guía de Compras y Reserva en Caja
              </button>
            </div>
          </div>

          {/* SECCIÓN 1: PROVEEDORES Y TAMAÑO DE PAGOS */}
          {seccionProfunda === 'proveedores' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Principales proveedores */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-2">
                  <h4 className="text-sm font-black text-slate-900">
                    Los 10 productos y proveedores que más dinero requieren
                  </h4>
                  <p className="text-xs text-slate-500">
                    Casi tres cuartas partes de todos los pagos de la tienda se concentran en estos 10 surtidores
                  </p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={PRINCIPALES_PROVEEDORES} layout="vertical" margin={{ left: 25, right: 15 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                        <YAxis type="category" dataKey="insumo" tick={{ fontSize: 11, fontWeight: 600 }} width={120} />
                        <Tooltip formatter={(v: number) => [fmtMXN(v), 'Total pagado']} />
                        <Bar dataKey="monto" name="Total pagado" fill="#059669" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Tamaño habitual de los cobros */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-2">
                  <h4 className="text-sm font-black text-slate-900">
                    ¿De qué tamaño son normalmente las notas de los repartidores?
                  </h4>
                  <p className="text-xs text-slate-500">
                    La mayoría de las visitas son pagos chicos (menores a $230), pero las notas mayores a $450 son las que vacían el cajón
                  </p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={RANGOS_DE_PAGO}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="rango" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(v: number) => [`${v} visitas`, 'Cantidad de cobros']} />
                        <Bar dataKey="entregas" name="Visitas de proveedor" fill="#0284c7" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Tabla clara de proveedores frecuentes */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
                <h4 className="text-sm font-black text-slate-900 mb-3">
                  Detalle de visitas y pago promedio de los principales proveedores
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold uppercase text-[11px]">
                        <th className="p-2.5">Proveedor / Mercancía</th>
                        <th className="p-2.5 text-center">Visitas registradas</th>
                        <th className="p-2.5 text-right">Pago promedio por visita</th>
                        <th className="p-2.5 text-right">Total acumulado</th>
                        <th className="p-2.5 text-right">Peso en el gasto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {PRINCIPALES_PROVEEDORES.map((p) => (
                        <tr key={p.insumo} className="hover:bg-slate-50/80">
                          <td className="p-2.5 font-bold text-slate-900">{p.insumo}</td>
                          <td className="p-2.5 text-center font-mono text-slate-600">{p.entregas}</td>
                          <td className="p-2.5 text-right font-mono font-semibold text-slate-800">
                            {fmtMXN(p.promedio_pago)}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-rose-600">
                            {fmtMXN(p.monto)}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-700">
                            {p.porcentaje}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SECCIÓN 2: VENTAS VS GASTOS Y COMPORTAMIENTO POR DÍA */}
          {seccionProfunda === 'dias' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-xs font-bold text-slate-500 block">VENTA DIARIA PROMEDIO</span>
                  <span className="text-2xl font-black font-mono text-emerald-700 mt-1 block">
                    {fmtMXN(resumenGlobal.promVentaDia)}
                  </span>
                  <span className="text-[11px] text-slate-500">Ingresos de clientes en mostrador</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-xs font-bold text-slate-500 block">PAGO DIARIO A PROVEEDORES</span>
                  <span className="text-2xl font-black font-mono text-rose-600 mt-1 block">
                    -{fmtMXN(resumenGlobal.promGastoDia)}
                  </span>
                  <span className="text-[11px] text-slate-500">Surtido de mercancía del día</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 shadow-xs">
                  <span className="text-xs font-bold text-emerald-800 block">UTILIDAD LIBRE POR DÍA</span>
                  <span className="text-2xl font-black font-mono text-emerald-900 mt-1 block">
                    {fmtMXN(resumenGlobal.promGananciaDia)}
                  </span>
                  <span className="text-[11px] text-emerald-800">Diferencia libre a favor del negocio</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Comparativa Ventas vs Gastos */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-2">
                  <h4 className="text-sm font-black text-slate-900">
                    Comparativa diaria: Ventas de mostrador contra Pagos a proveedores
                  </h4>
                  <p className="text-xs text-slate-500">
                    Últimos 30 días registrados: fines de semana suben las ventas mientras los gastos se mantienen controlados
                  </p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={ultimos30Comparativa}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="fecha" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} />
                        <Tooltip formatter={(v: number, name: string) => [fmtMXN(v), name]} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="ventas" name="Ventas del día" stroke="#059669" strokeWidth={2.5} dot={false} />
                        <Line type="monotone" dataKey="gastos" name="Pagos a proveedores" stroke="#e11d48" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Gasto por día de la semana */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-2">
                  <h4 className="text-sm font-black text-slate-900">
                    ¿Qué días de la semana exigen más efectivo para Bolillo y Tortilla?
                  </h4>
                  <p className="text-xs text-slate-500">
                    La tortilla se mantiene estable toda la semana, pero el bolillo sube fuerte cada lunes y sábado
                  </p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={GASTO_POR_DIA_SEMANA}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="dia" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} />
                        <Tooltip formatter={(v: number, name: string) => [fmtMXN(v), name]} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="bolillo" name="Gasto en Bolillo" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="tortilla" name="Gasto en Tortillas Mirador" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECCIÓN 3: PLANEACIÓN Y GUÍA PRÁCTICA DE COMPRAS */}
          {seccionProfunda === 'planeacion' && (
            <div className="space-y-5">
              {/* Pronóstico práctico de ventas vs pagos próximos 7 días + Semáforo semanal de caja */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-emerald-600" />
                      <h4 className="text-sm font-black text-slate-900">
                        Ventas esperadas vs. pagos a repartidores (Próximos 7 días)
                      </h4>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Ganancia libre estimada: ~{fmtMXN(24185)} / semana
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Compara cuánto efectivo se espera vender cada día frente a lo que pedirán los repartidores para anticipar tus días fuertes.
                  </p>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={PRONOSTICO_VENTAS_SEMANA}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="dia" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} />
                        <Tooltip formatter={(v: number, name: string) => [fmtMXN(v), name]} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="venta_esperada" name="Venta esperada en caja" fill="#10b981" radius={[5, 5, 0, 0]} />
                        <Line type="monotone" dataKey="gasto_esperado" name="Pagos a proveedores" stroke="#e11d48" strokeWidth={2.5} dot={{ r: 4 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <Calendar className="w-5 h-5 text-amber-600" />
                      <h4 className="text-sm font-black text-slate-900">
                        Comportamiento habitual del cajón
                      </h4>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      De cada 7 días de trabajo en la tienda, así se reparte normalmente la carga de pagos frente a las ventas:
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="flex items-center justify-between text-xs font-extrabold text-emerald-900">
                        <span>🟢 Caja holgada</span>
                        <span>~35% de los días</span>
                      </div>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Los pagos a proveedores usan menos del 40% de la venta del día (viernes y fines de semana).
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                      <div className="flex items-center justify-between text-xs font-extrabold text-sky-900">
                        <span>🔵 Flujo moderado</span>
                        <span>~38% de los días</span>
                      </div>
                      <p className="text-[11px] text-sky-800 mt-0.5">
                        Pagos equilibrados entre el 40% y 50% de la venta diaria (martes a jueves).
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="flex items-center justify-between text-xs font-extrabold text-amber-900">
                        <span>🟠 Días de cuidar cambio</span>
                        <span>~27% (2 días/sem)</span>
                      </div>
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        Más de la mitad de la venta se va en resurtido (lunes y quincenas). Conviene tener listo el sobre apartado.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-600" />
                  <h4 className="text-sm font-black text-slate-900">
                    Tabla rápida de pedidos sugeridos por día de la semana
                  </h4>
                </div>
                <p className="text-xs text-slate-500">
                  Guía sencilla para ambos turnos en mostrador para pedir lo justo, tener siempre producto fresco y cuidar el efectivo.
                </p>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold uppercase text-[11px]">
                        <th className="p-3">Día de la semana</th>
                        <th className="p-3">Efectivo sugerido en sobre</th>
                        <th className="p-3">Pedido sugerido de Bolillo</th>
                        <th className="p-3">Tortillas Mirador (1/2 kg)</th>
                        <th className="p-3">Recomendación para el turno</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="p-3 font-black text-slate-900">Lunes</td>
                        <td className="p-3 font-mono font-bold text-rose-600">$2,950 – $3,300</td>
                        <td className="p-3 font-semibold">100 a 105 piezas</td>
                        <td className="p-3 font-semibold">36 a 40 piezas</td>
                        <td className="p-3 text-slate-600">Día de mayor recarga; usar el sobre apartado desde el sábado.</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-black text-slate-900">Martes</td>
                        <td className="p-3 font-mono font-bold text-slate-800">$2,450 – $2,700</td>
                        <td className="p-3 font-semibold">85 a 90 piezas</td>
                        <td className="p-3 font-semibold">36 piezas</td>
                        <td className="p-3 text-slate-600">Flujo estable; revisar faltantes de lácteos y cremería.</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-black text-slate-900">Miércoles y Jueves</td>
                        <td className="p-3 font-mono font-bold text-emerald-700">$2,300 – $2,500</td>
                        <td className="p-3 font-semibold">Máximo 75 piezas</td>
                        <td className="p-3 font-semibold">34 a 36 piezas</td>
                        <td className="p-3 text-slate-600">Días más tranquilos; ideal para recibir abarrotes de anaquel.</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-black text-slate-900">Viernes</td>
                        <td className="p-3 font-mono font-bold text-slate-800">$2,500 – $2,800</td>
                        <td className="p-3 font-semibold">90 piezas</td>
                        <td className="p-3 font-semibold">38 piezas</td>
                        <td className="p-3 text-slate-600">Preparar refrescos fríos, hielo y botanas para el fin de semana.</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-black text-slate-900">Sábado y Domingo</td>
                        <td className="p-3 font-mono font-bold text-amber-700">$2,600 – $3,100</td>
                        <td className="p-3 font-semibold">90 a 95 piezas</td>
                        <td className="p-3 font-semibold">38 a 40 piezas</td>
                        <td className="p-3 text-slate-600">Mayor venta a clientes; al corte del sábado apartar el sobre del lunes.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
