export type TipoCuenta = "efectivo" | "banco" | "tarjeta" | "ahorro" | "inversion" | "otro";
export type TipoCategoria = "gasto" | "ingreso";
export type TipoMovimiento = "gasto" | "ingreso" | "transferencia";
export type Frecuencia = "semanal" | "quincenal" | "mensual" | "anual";

export interface Moneda {
  codigo: string;
  nombre: string;
  simbolo: string;
  es_base: boolean;
  tasa_actual: number;
  fecha_tasa: string | null;
}

export interface Tasa {
  id: number;
  moneda_codigo: string;
  fecha: string;
  tasa: number;
}

export interface Cuenta {
  id: number;
  nombre: string;
  tipo: TipoCuenta;
  moneda_codigo: string;
  saldo_inicial: number;
  color: string;
  incluir_en_total: boolean;
  archivada: boolean;
  orden: number;
  saldo: number;
  saldo_base: number;
  num_movimientos: number;
}
export type CuentaIn = Omit<Cuenta, "id" | "saldo" | "saldo_base" | "num_movimientos">;

export interface Categoria {
  id: number;
  nombre: string;
  tipo: TipoCategoria;
  color: string;
  icono: string;
  excluir_de_analisis: boolean;
  archivada: boolean;
}
export type CategoriaIn = Omit<Categoria, "id">;

export interface Movimiento {
  id: number;
  tipo: TipoMovimiento;
  fecha: string;
  cuenta_id: number;
  monto: number;
  categoria_id: number | null;
  cuenta_destino_id: number | null;
  monto_destino: number | null;
  nota: string;
  recurrente_id: number | null;
  valor_base: number;
}
export interface MovimientoIn {
  tipo: TipoMovimiento;
  fecha: string;
  cuenta_id: number;
  monto: number;
  categoria_id?: number | null;
  cuenta_destino_id?: number | null;
  monto_destino?: number | null;
  nota: string;
}
export interface MovimientosPage {
  items: Movimiento[];
  total: number;
  total_ingresos_base: number;
  total_gastos_base: number;
}

export interface PresupuestoEstado {
  id: number;
  categoria_id: number;
  categoria: string;
  color: string;
  limite: number;
  gastado: number;
  proyectado: number;
  porcentaje: number;
  estado: "ok" | "cerca" | "excedido" | "en_camino_a_exceder";
}

export interface Recurrente {
  id: number;
  nombre: string;
  tipo: TipoCategoria;
  cuenta_id: number;
  categoria_id: number;
  monto: number;
  frecuencia: Frecuencia;
  proxima_fecha: string;
  activo: boolean;
  nota: string;
  monto_mensual_base: number;
}
export type RecurrenteIn = Omit<Recurrente, "id" | "monto_mensual_base">;

export interface CategoriaTotal {
  categoria_id: number;
  nombre: string;
  color: string;
  icono: string;
  total: number;
  porcentaje: number;
  mes_anterior: number;
  promedio_3m: number | null;
  proyectado?: number;
}

export interface PuntoTendencia {
  mes: string;
  ingresos: number;
  gastos: number;
  ahorro: number;
}

export interface Resumen {
  moneda_base: string;
  patrimonio: number;
  por_moneda: { moneda: string; total: number; total_base: number }[];
  mes: string;
  ingresos_mes: number;
  gastos_mes: number;
  ahorro_mes: number;
  ingresos_mes_anterior: number;
  gastos_mes_anterior: number;
  tendencia: PuntoTendencia[];
  top_categorias: CategoriaTotal[];
}

export interface AnalisisMes {
  mes: string;
  ingresos: number;
  gastos: number;
  ahorro: number;
  tasa_ahorro: number | null;
  ingresos_mes_anterior: number;
  gastos_mes_anterior: number;
  categorias: CategoriaTotal[];
  diario: { dia: number; gasto: number; acumulado: number }[];
  diario_mes_anterior: { dia: number; gasto: number; acumulado: number }[];
}

export interface Alerta {
  nivel: "aviso" | "bien" | "info";
  texto: string;
}

export interface Proyeccion {
  mes: string;
  dias_mes: number;
  dias_transcurridos: number;
  gastado: number;
  ingresado: number;
  gastos_recurrentes_pendientes: number;
  ingresos_recurrentes_pendientes: number;
  ritmo_diario_variable: number;
  proyeccion_fin_mes: number;
  proyeccion_simple: number;
  gasto_promedio_3m: number | null;
  gasto_promedio_6m: number | null;
  ingreso_promedio_3m: number | null;
  meses_con_historia: number;
  tendencia_mensual: number | null;
  gasto_mensual_esperado: number;
  ingreso_mensual_esperado: number;
  ahorro_mensual_esperado: number;
  gasto_12_meses: number;
  ahorro_12_meses: number;
  patrimonio_actual: number;
  meses_de_autonomia: number | null;
  compromisos_mensuales_gasto: number;
  compromisos_mensuales_ingreso: number;
  serie_patrimonio: { mes: string; patrimonio: number }[];
  categorias: (CategoriaTotal & { proyectado: number })[];
  alertas: Alerta[];
}
