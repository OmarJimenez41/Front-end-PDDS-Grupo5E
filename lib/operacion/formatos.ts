import type { EstadoPedido } from '@/lib/api/operacion'

export function fechaDesdeBase(base: string, horas: number): string {
  const [anio, mes, dia] = base.split('-').map(Number)
  const fecha = new Date(Date.UTC(anio, mes - 1, dia) + Math.round(horas * 60) * 60000)
  const dosDigitos = (n: number) => String(n).padStart(2, '0')
  const fechaLocal = [dosDigitos(fecha.getUTCDate()), dosDigitos(fecha.getUTCMonth() + 1), fecha.getUTCFullYear()].join('/')
  const horaLocal = [dosDigitos(fecha.getUTCHours()), dosDigitos(fecha.getUTCMinutes())].join(':')
  return fechaLocal + ' · ' + horaLocal
}

export const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  PENDIENTE: 'Pendiente de asignar',
  ASIGNADO: 'Asignado a una ruta',
  EN_RUTA: 'En ruta',
  ENTREGADO: 'Entregado',
  NO_ENTREGADO: 'No entregado',
}
