import type { Metadata } from 'next'
import RegistroPedidos from './registro-pedidos'

export const metadata: Metadata = { title: 'PaqRap · Registro de pedidos' }

export default async function PaginaPedidos({ searchParams }: {
  searchParams: Promise<{ escenario?: string | string[] }>
}) {
  const { escenario } = await searchParams
  const id = typeof escenario === 'string' ? Number(escenario) : 0
  return <RegistroPedidos seleccionado={Number.isSafeInteger(id) && id > 0 ? id : null} />
}
