// Operación financiera atómica por CEA. Nunca se ejecuta desde el navegador
// directamente contra Supabase: requiere sesión administrativa firmada.
import { NextResponse } from 'next/server'
import { jwtVerify } from 'jose'
import { obtenerSupabaseAdminEmpresaDesdeRequest, respuestaErrorEmpresa } from '@/lib/supabaseEmpresaServer'

export async function POST(request) {
  try {
    const token = request.cookies.get(process.env.COOKIE_NAME || 'cea_session')?.value
    if (!token || !process.env.AUTH_SECRET) {
      return NextResponse.json({ status: 'error', message: 'Se requiere una sesión administrativa válida.' }, { status: 401 })
    }
    let sesion
    try {
      const verificada = await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET))
      sesion = verificada.payload
    } catch {
      return NextResponse.json({ status: 'error', message: 'La sesión ha expirado. Ingrese nuevamente.' }, { status: 401 })
    }
    if (String(sesion.rol || '').toUpperCase() !== 'ADMINISTRATIVO') {
      return NextResponse.json({ status: 'error', message: 'No está autorizado para corregir movimientos de Caja.' }, { status: 403 })
    }

    const body = await request.json()
    const nit = String(body?.nit || '').trim()
    if (!nit || nit !== String(sesion.nitEmpresa || '').trim()) {
      return NextResponse.json({ status: 'error', message: 'La empresa seleccionada no coincide con la sesión.' }, { status: 403 })
    }
    const cuentaId = Number(body?.cuenta_id)
    const reciboId = Number(body?.recibo_id)
    const motivo = String(body?.motivo || '').trim()
    const componentes = body?.componentes
    const valorRecibido = Number(body?.valor_recibido)
    if (!Number.isSafeInteger(cuentaId) || cuentaId <= 0 ||
        !Number.isSafeInteger(reciboId) || reciboId <= 0 ||
        motivo.length < 8 || motivo.length > 500 ||
        !Array.isArray(componentes) || componentes.length < 2 || componentes.length > 20 ||
        !Number.isFinite(valorRecibido) || valorRecibido <= 0 ||
        Math.round(valorRecibido * 100) !== valorRecibido * 100 ||
        componentes.some(c => !Number.isSafeInteger(Number(c?.id)) || Number(c.id) <= 0 ||
          c?.valor === '' || c?.valor === null || !Number.isFinite(Number(c?.valor)) ||
          Number(c.valor) < 0 || Math.round(Number(c.valor) * 100) !== Number(c.valor) * 100)) {
      return NextResponse.json({ status: 'error', message: 'Revise la cuenta, el recibo, los valores y el motivo (mínimo 8 caracteres).' }, { status: 400 })
    }
    const usuario = String(sesion.usuario || sesion.documento || '').trim()
    if (!usuario) return NextResponse.json({ status: 'error', message: 'No se identificó al usuario de sesión.' }, { status: 401 })

    const { supabaseAdmin } = await obtenerSupabaseAdminEmpresaDesdeRequest(request, { nit })
    const { data, error } = await supabaseAdmin.rpc('caja_corregir_obligacion_recibo_conjunto', {
      p_cuenta_id: cuentaId,
      p_recibo_id: reciboId,
      p_componentes: componentes.map(c => ({ id: Number(c.id), valor: Number(c.valor) })),
      p_motivo: motivo,
      p_usuario: usuario,
      p_valor_recibido: valorRecibido,
    })
    if (error) {
      const faltaFuncion = error.code === 'PGRST202' || error.code === '42883'
      return NextResponse.json({
        status: 'error',
        message: faltaFuncion
          ? 'La corrección conjunta aún no está habilitada en la base empresarial. Administración debe instalar la migración SQL correspondiente.'
          : error.message || 'No fue posible realizar la corrección conjunta.',
      }, { status: faltaFuncion ? 503 : 409 })
    }
    return NextResponse.json({ status: 'success', message: 'Corrección conjunta registrada y auditada.', data })
  } catch (e) {
    const respuesta = respuestaErrorEmpresa(e)
    return NextResponse.json(respuesta.body, { status: respuesta.status })
  }
}
