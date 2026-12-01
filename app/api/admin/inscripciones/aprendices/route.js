// app/api/admin/inscripciones/aprendices/route.js

import { NextResponse } from 'next/server'
import { ORDEN_CATEGORIAS, extraerCategoriasHistorial, validarSeleccionCategorias, categoriasBloqueadasPorPendientes } from '@/lib/reglasCategoriasInscripciones'

import { corregirIdentidadCategoria } from '@/lib/corregirIdentidadMatricula'

import {
  obtenerSupabaseAdminEmpresaDesdeRequest,
  respuestaErrorEmpresa,
} from '@/lib/supabaseEmpresaServer'

// =========================================================
// CONSTANTES
// =========================================================

const CATS_VALIDAS_GENERALES = new Set(ORDEN_CATEGORIAS)

const ORIGENES_MATRICULA = new Set([
  'DIRECTO',
  'CONVENIO',
])

const LIMITE_CONSULTA = 100

// =========================================================
// RESPUESTA ERROR
// =========================================================

function respuestaError(
  error
) {
  const respuesta =
    respuestaErrorEmpresa(
      error
    )

  return NextResponse.json(
    respuesta.body,
    {
      status:
        respuesta.status,
    }
  )
}

// =========================================================
// HELPERS GENERALES
// =========================================================

function normalizarTexto(
  valor
) {
  return String(
    valor ?? ''
  ).trim()
}

function normalizarMayusculas(
  valor
) {
  return normalizarTexto(
    valor
  ).toUpperCase()
}

function normalizarCorreo(
  valor
) {
  return normalizarTexto(
    valor
  ).toLowerCase()
}

function limpiarBusqueda(
  valor
) {
  // Eliminar caracteres especiales de la sintaxis de filtros PostgREST.
  return normalizarTexto(valor)
    .replace(/[%_(),."'\\\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function fechaValida(
  valor
) {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    normalizarTexto(
      valor
    )
  )
}

function nombreEmpresa(
  empresa
) {
  return (
    empresa?.nombre ||
    empresa?.nombre_empresa ||
    empresa?.razon_social ||
    ''
  )
}

function toIntOrNull(
  valor
) {
  if (
    valor === '' ||
    valor === null ||
    valor === undefined
  ) {
    return null
  }

  const numero =
    Number(
      valor
    )

  if (
    !Number.isFinite(
      numero
    )
  ) {
    return null
  }

  return Math.trunc(
    numero
  )
}

function toNumeroPositivoOrNull(
  valor
) {
  if (
    valor === '' ||
    valor === null ||
    valor === undefined
  ) {
    return null
  }

  const numero =
    Number(
      valor
    )

  if (
    !Number.isFinite(
      numero
    ) ||
    numero <= 0
  ) {
    return null
  }

  return Math.round(
    numero * 100
  ) / 100
}

// =========================================================
// EMPRESA / NIVEL CEA
// =========================================================

function construirEmpresaRespuesta(
  empresa
) {
  return {
    nit:
      empresa?.nit ||
      '',

    nombre:
      nombreEmpresa(
        empresa
      ),

    nivel_cea:
      empresa?.nivel_cea ||
      '',

    categorias_habilitadas:
      Array.isArray(
        empresa
          ?.categorias_habilitadas
      )
        ? empresa
            .categorias_habilitadas
        : [],
  }
}

function obtenerCategoriasHabilitadasEmpresa(
  empresa
) {
  return (
    Array.isArray(
      empresa
        ?.categorias_habilitadas
    )
      ? empresa
          .categorias_habilitadas
      : []
  )
    .map(
      categoria =>
        normalizarMayusculas(
          categoria
        )
    )
    .filter(
      categoria =>
        CATS_VALIDAS_GENERALES.has(
          categoria
        )
    )
}

function validarCategoriasPorNivel(
  categorias,
  empresa
) {
  const habilitadas =
    obtenerCategoriasHabilitadasEmpresa(
      empresa
    )

  if (
    habilitadas.length ===
    0
  ) {
    return {
      ok:
        false,

      message:
        'El CEA no tiene categorías habilitadas configuradas en la base MASTER.',
    }
  }

  const noPermitidas =
    categorias.filter(
      categoria =>
        !habilitadas.includes(
          categoria
        )
    )

  if (
    noPermitidas.length >
    0
  ) {
    return {
      ok:
        false,

      message:
        noPermitidas.length ===
        1
          ? `La categoría ${noPermitidas[0]} no está autorizada para ${empresa?.nivel_cea || 'el nivel actual del CEA'}.`
          : `Las categorías ${noPermitidas.join(', ')} no están autorizadas para ${empresa?.nivel_cea || 'el nivel actual del CEA'}.`,
    }
  }

  return {
    ok:
      true,

    habilitadas,
  }
}

// =========================================================
// CATEGORÍAS
// =========================================================

function limpiarCategorias(
  valor
) {
  if (
    !Array.isArray(
      valor
    )
  ) {
    return []
  }

  const salida = []

  for (
    const item of
      valor
  ) {
    const categoria =
      normalizarMayusculas(
        item
      )

    if (
      CATS_VALIDAS_GENERALES.has(
        categoria
      ) &&
      !salida.includes(
        categoria
      )
    ) {
      salida.push(
        categoria
      )
    }
  }

  return salida
}

function obtenerCategoriaRegistro(
  registro
) {
  if (
    Array.isArray(
      registro?.categorias
    ) &&
    registro.categorias.length >
      0
  ) {
    return normalizarMayusculas(
      registro.categorias[0]
    )
  }

  if (
    registro?.categoria
  ) {
    return normalizarMayusculas(
      registro.categoria
    )
  }

  return ''
}

// =========================================================
// ESTADO MATRÍCULA
// =========================================================

function esMatriculaFinalizada(
  estado
) {
  const valor =
    normalizarMayusculas(
      estado
    )

  return [
    'CERTIFICADO',
    'FINALIZADO',
    'CERRADO',
    'RETIRADO',
    'CANCELADO',
  ].includes(
    valor
  )
}

// =========================================================
// ORIGEN MATRÍCULA
// =========================================================

function normalizarOrigenMatricula(
  valor
) {
  const origen =
    normalizarMayusculas(
      valor
    ) ||
    'DIRECTO'

  if (
    !ORIGENES_MATRICULA.has(
      origen
    )
  ) {
    return ''
  }

  return origen
}

// =========================================================
// CONVENIOS
// =========================================================

async function obtenerConvenios(
  supabase
) {
  const {
    data,
    error,
  } =
    await supabase
      .from(
        'convenios'
      )
      .select(`
        id,
        nombre,
        documento,
        celular,
        direccion,
        correo,
        activo
      `)
      .eq(
        'activo',
        true
      )
      .order(
        'nombre',
        {
          ascending:
            true,
        }
      )

  if (
    error
  ) {
    throw new Error(
      `No fue posible consultar los convenios: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// =========================================================
// RESOLVER CONVENIO
// =========================================================

async function resolverConvenioSeleccionado(
  supabase,
  body,
  origenMatricula
) {
  if (
    origenMatricula ===
    'DIRECTO'
  ) {
    return {
      id:
        null,

      nombre:
        '',

      documento:
        '',

      celular:
        '',

      direccion:
        '',

      correo:
        '',
    }
  }

  const convenioId =
    toIntOrNull(
      body?.convenio_id
    )

  if (
    !convenioId
  ) {
    throw new Error(
      'Debe seleccionar un convenio para una matrícula de origen CONVENIO.'
    )
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'convenios'
      )
      .select(`
        id,
        nombre,
        documento,
        celular,
        direccion,
        correo,
        activo
      `)
      .eq(
        'id',
        convenioId
      )
      .maybeSingle()

  if (
    error
  ) {
    throw new Error(
      `No fue posible validar el convenio: ${error.message}`
    )
  }

  if (
    !data
  ) {
    throw new Error(
      'El convenio seleccionado no existe.'
    )
  }

  if (
    data.activo !==
    true
  ) {
    throw new Error(
      'El convenio seleccionado se encuentra inactivo.'
    )
  }

  return {
    id:
      data.id,

    nombre:
      normalizarMayusculas(
        data.nombre
      ),

    documento:
      data.documento ||
      '',

    celular:
      data.celular ||
      '',

    direccion:
      data.direccion ||
      '',

    correo:
      data.correo ||
      '',
  }
}

// =========================================================
// CREAR CONVENIO RÁPIDO
// =========================================================

async function crearConvenioRapido(
  supabase,
  body
) {
  const nombre =
    normalizarMayusculas(
      body?.nombre
    )

  if (
    !nombre
  ) {
    const error =
      new Error(
        'El nombre del convenio es obligatorio.'
      )

    error.status =
      400

    throw error
  }

  const {
    data:
      existentes,

    error:
      errorExistentes,
  } =
    await supabase
      .from(
        'convenios'
      )
      .select(`
        id,
        nombre,
        documento,
        celular,
        direccion,
        correo,
        activo
      `)
      .ilike(
        'nombre',
        nombre
      )
      .limit(
        1
      )

  if (
    errorExistentes
  ) {
    throw new Error(
      `No fue posible validar el convenio: ${errorExistentes.message}`
    )
  }

  if (
    Array.isArray(
      existentes
    ) &&
    existentes.length >
      0
  ) {
    const existente =
      existentes[0]

    if (
      existente.activo ===
      true
    ) {
      const error =
        new Error(
          `Ya existe el convenio ${normalizarMayusculas(
            existente.nombre
          )}.`
        )

      error.status =
        409

      error.data =
        existente

      throw error
    }

    const {
      data,
      error,
    } =
      await supabase
        .from(
          'convenios'
        )
        .update({
          documento:
            normalizarTexto(
              body?.documento
            ) ||
            existente.documento ||
            null,

          celular:
            normalizarTexto(
              body?.celular
            ) ||
            existente.celular ||
            null,

          direccion:
            normalizarMayusculas(
              body?.direccion
            ) ||
            existente.direccion ||
            null,

          correo:
            normalizarCorreo(
              body?.correo
            ) ||
            existente.correo ||
            null,

          activo:
            true,

          updated_at:
            new Date()
              .toISOString(),
        })
        .eq(
          'id',
          existente.id
        )
        .select(`
          id,
          nombre,
          documento,
          celular,
          direccion,
          correo,
          activo
        `)
        .single()

    if (
      error
    ) {
      throw new Error(
        `No fue posible reactivar el convenio: ${error.message}`
      )
    }

    return data
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'convenios'
      )
      .insert({
        nombre,

        documento:
          normalizarTexto(
            body?.documento
          ) ||
          null,

        celular:
          normalizarTexto(
            body?.celular
          ) ||
          null,

        direccion:
          normalizarMayusculas(
            body?.direccion
          ) ||
          null,

        correo:
          normalizarCorreo(
            body?.correo
          ) ||
          null,

        activo:
          true,
      })
      .select(`
        id,
        nombre,
        documento,
        celular,
        direccion,
        correo,
        activo
      `)
      .single()

  if (
    error
  ) {
    throw new Error(
      `No fue posible crear el convenio: ${error.message}`
    )
  }

  return data
}

// =========================================================
// HISTORIAL
// =========================================================

async function obtenerHistorial(
  supabase,
  documento
) {
  const documentoNormalizado =
    normalizarTexto(
      documento
    )

  if (
    !documentoNormalizado
  ) {
    return []
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'aprendices'
      )
      .select('*')
      .eq(
        'documento',
        documentoNormalizado
      )
      .order(
        'fecha_matricula',
        { ascending: false }
      )
      .order(
        'id',
        { ascending: false }
      )

  if (
    error
  ) {
    throw new Error(
      `No fue posible consultar el historial del aprendiz: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// Excepción explícita para matrículas históricas que nunca iniciaron formación.
// Se registra en las observaciones del Control RUNT original (sin alterar estados).
const MARCA_NO_CURSADA='[CEA_MATRICULA_HISTORICA_NO_CURSADA]'
const MARCA_REPETICION='[CEA_REPETICION_CURSO_AUTORIZADA]'
const esRepeticionAutorizada=c=>String(c?.observaciones||'').includes(MARCA_REPETICION)
const esNoCursada=control=>String(control?.observaciones||'').includes(MARCA_NO_CURSADA)
async function controlesExcepcionHistorica(supabase,historial) {
  const ids=(historial||[]).map(r=>Number(r.id)).filter(Number.isSafeInteger)
  if(!ids.length)return {excluidas:new Set(),controles:new Map(),repetibles:new Map()}
  const {data,error}=await supabase.from('control_runt')
    .select('id,matricula_id,numero_proceso,estado_registro,fecha_registro,estado_certificacion,fecha_certificacion,observaciones,created_at')
    .in('matricula_id',ids).order('numero_proceso',{ascending:false})
    .order('created_at',{ascending:false})
  if(error)throw new Error('No fue posible comprobar las excepciones históricas: '+error.message)
  const controles=new Map()
  for(const c of data||[])if(!controles.has(String(c.matricula_id)))controles.set(String(c.matricula_id),c)
  const excluidas=new Set((historial||[]).filter(r=>
    esNoCursada(controles.get(String(r.id)))).map(r=>Number(r.id)))
  // Una autorización de repetición solo sirve una vez: cuando se crea el
  // nuevo control vinculado al anterior, deja de desbloquear la categoría.
  const candidatos=[...controles.values()].filter(c=>esRepeticionAutorizada(c))
  const usados=new Set()
  if(candidatos.length){
    const {data:enlaces,error:errorEnlaces}=await supabase.from('control_runt')
      .select('control_runt_anterior_id').in('control_runt_anterior_id',candidatos.map(c=>c.id))
    if(errorEnlaces)throw new Error('No fue posible comprobar repetición anterior: '+errorEnlaces.message)
    for(const enlace of enlaces||[])usados.add(Number(enlace.control_runt_anterior_id))
  }
  const repetibles=new Map()
  for(const r of historial||[]){
    const control=controles.get(String(r.id))
    if(control&&esRepeticionAutorizada(control)&&!usados.has(Number(control.id))&&
       !excluidas.has(Number(r.id))){
      // No permitir usar una autorización vieja si existe otra matrícula
      // posterior en la misma categoría.
      const cat=extraerCategoriasHistorial([r])
      if(cat.length===1 && !(historial||[]).some(otro=>
        Number(otro.id)!==Number(r.id)&&
        extraerCategoriasHistorial([otro]).includes(cat[0])&&
        (String(otro.fecha_matricula||'')>String(r.fecha_matricula||'')||
        (String(otro.fecha_matricula||'')===String(r.fecha_matricula||'')&&Number(otro.id)>Number(r.id)))))
        repetibles.set(Number(r.id),{categoria:cat[0],control_id:control.id})
    }
  }
  return {excluidas,controles,repetibles}
}
async function historialHabilitadoMatricula(supabase,historial) {
  const {excluidas,controles,repetibles}=await controlesExcepcionHistorica(supabase,historial)
  return {historico:(historial||[]).filter(r=>!excluidas.has(Number(r.id))&&!repetibles.has(Number(r.id))),
    excluidas,controles,repetibles}
}

// =========================================================
// BLOQUEO DE NUEVA MATRÍCULA POR CERTIFICACIÓN PENDIENTE
// Una matrícula anterior no certificada requiere revisión del expediente.
// Se comprueba RUNT, nunca el estado genérico histórico de aprendices.
// =========================================================

async function verificarCertificacionHistorial(supabase, historial) {
  const registros = Array.isArray(historial) ? historial : []
  if (!registros.length) return { bloqueada: false, pendientes: [] }

  const ids = registros.map(item => Number(item.id)).filter(Number.isSafeInteger)
  const controles = await obtenerControlesRuntExpediente(supabase, ids)
  const actuales = construirMapaRuntActual(controles)
  const pendientes = []

  for (const registro of registros) {
    const control = actuales.get(String(registro.id))
    const certificado = String(control?.estado_certificacion || '').trim().toUpperCase() === 'CERTIFICADO'
    if (!certificado) {
      const cats = extraerCategoriasHistorial([registro])
      pendientes.push({
        matricula_id: registro.id,
        consecutivo: registro.consecutivo || '',
        categorias: cats,
        estado: !control ? 'SIN_CONTROL_RUNT' : 'NO_CERTIFICADO',
      })
    }
  }
  return { bloqueada: pendientes.length > 0, pendientes }
}

// =========================================================
// ESTADO OPERATIVO RUNT (NO ALTERA aprendices.estado)
// Debe conservar la regla de 90 dias de /api/admin/runt.
// =========================================================

const DIAS_VIGENCIA_RUNT_INSCRIPCIONES = 90

function fechaBogotaInscripciones() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function diasEntreFechasRunt(desde, hasta) {
  const a = Date.parse(`${desde}T00:00:00Z`)
  const b = Date.parse(`${hasta}T00:00:00Z`)
  return Number.isFinite(a) && Number.isFinite(b)
    ? Math.round((b - a) / 86400000)
    : null
}

function calcularEstadoOperativoRunt(control) {
  if (!control) {
    return { estado: 'SIN_CONTROL', etiqueta: 'SIN CONTROL', dias_restantes: null,
      dias_transcurridos: null, progreso: null, fecha_registro: null, fecha_certificacion: null, fecha_limite: null, numero_proceso: null }
  }

  const numeroProceso = control.numero_proceso || 1
  const fechaRegistro = normalizarTexto(control.fecha_registro).slice(0, 10) || null
  const diasTranscurridos = fechaRegistro
    ? diasEntreFechasRunt(fechaRegistro, fechaBogotaInscripciones())
    : null
  const fechaLimite = fechaRegistro
    ? new Date(Date.parse(`${fechaRegistro}T00:00:00Z`) + DIAS_VIGENCIA_RUNT_INSCRIPCIONES * 86400000)
        .toISOString().slice(0, 10)
    : null

  const base = {
    numero_proceso: numeroProceso,
    fecha_registro: fechaRegistro,
    fecha_certificacion: normalizarTexto(control.fecha_certificacion).slice(0, 10) || null,
    fecha_limite: fechaLimite,
    dias_transcurridos: diasTranscurridos,
    dias_restantes: null,
    progreso: diasTranscurridos === null ? null
      : Math.max(0, Math.min(100, Math.round(diasTranscurridos / DIAS_VIGENCIA_RUNT_INSCRIPCIONES * 100))),
  }

  if (normalizarMayusculas(control.estado_certificacion) === 'CERTIFICADO') {
    return { ...base, estado: 'CERTIFICADO', etiqueta: 'CERTIFICADO' }
  }

  if (normalizarMayusculas(control.estado_registro) !== 'REGISTRADO' ||
      !fechaRegistro || !fechaLimite) {
    return { ...base, estado: 'PENDIENTE_RUNT', etiqueta: 'PENDIENTE RUNT',
      dias_transcurridos: null, progreso: null }
  }

  const restantes = diasEntreFechasRunt(fechaBogotaInscripciones(), fechaLimite)
  if (restantes === null) {
    return { ...base, estado: 'PENDIENTE_RUNT', etiqueta: 'PENDIENTE RUNT',
      dias_transcurridos: null, progreso: null }
  }

  let estado = 'EN_PROCESO'
  let etiqueta = 'EN PROCESO'
  if (restantes < 0) { estado = 'VENCIDO'; etiqueta = 'VENCIDO' }
  else if (restantes <= 15) { estado = 'POR_VENCER'; etiqueta = 'POR VENCER' }

  return { ...base, estado, etiqueta, dias_restantes: restantes }
}

function estadoConContinuacionPendiente(estado, control, continuaciones) {
  if (estado?.estado !== 'VENCIDO' || !control || !Array.isArray(continuaciones)) {
    return estado
  }
  const fechaControl = Date.parse(control.created_at || '')
  const existeContinuacion = Number.isFinite(fechaControl) &&
    continuaciones.some(item => Date.parse(item.created_at || '') > fechaControl)
  return existeContinuacion
    ? { ...estado, continuacion_pendiente: true }
    : estado
}

// =========================================================
// CONSULTA GENERAL
// =========================================================

async function consultarAprendices({
  supabase,
  busqueda = '',
  fechaInicio = '',
  fechaFin = '',
  estadoRunt = '',
  origen = '',
  categoriaFiltro = '',
  pagina = 1,
  porPagina = 25,
}) {
  let consulta =
    supabase
      .from(
        'aprendices'
      )
      .select(`
        id,
        consecutivo,
        fecha_matricula,
        tipo_doc,
        documento,
        nombres,
        apellidos,
        celular,
        correo,
        convenio,
        convenio_id,
        origen_matricula,
        categorias,
        estado,
        created_at
      `, { count: 'exact' })

  if (
    fechaInicio
  ) {
    consulta =
      consulta.gte(
        'fecha_matricula',
        fechaInicio
      )
  }

  if (
    fechaFin
  ) {
    consulta =
      consulta.lte(
        'fecha_matricula',
        fechaFin
      )
  }

  if (categoriaFiltro) {
    consulta = consulta.overlaps('categorias', [categoriaFiltro])
  }

  if (origen === 'DIRECTO' || origen === 'CONVENIO') {
    consulta = consulta.eq('origen_matricula', origen)
  } else if (origen.startsWith('CONVENIO:')) {
    const convenioId = Number(origen.slice('CONVENIO:'.length))
    if (!Number.isSafeInteger(convenioId) || convenioId <= 0) {
      throw new Error('El convenio seleccionado no es válido.')
    }
    consulta = consulta.eq('origen_matricula', 'CONVENIO').eq('convenio_id', convenioId)
  }

  const termino =
    limpiarBusqueda(
      busqueda
    )

  if (
    termino
  ) {
    const categoria =
      termino.toUpperCase()

    if (
      CATS_VALIDAS_GENERALES.has(
        categoria
      )
    ) {
      consulta =
        consulta.overlaps(
          'categorias',
          [
            categoria,
          ]
        )
    } else {
      const palabras = termino.split(/\s+/).filter(Boolean)
      const alternativas = [
        `documento.ilike.%${termino}%`,
        `nombres.ilike.%${termino}%`,
        `apellidos.ilike.%${termino}%`,
        `consecutivo.ilike.%${termino}%`,
      ]
      // Permitir buscar por nombre y apellido juntos, en cualquier combinación.
      if (palabras.length >= 2) {
        const primero = palabras[0]
        const resto = palabras.slice(1).join(' ')
        alternativas.push(
          `and(nombres.ilike.%${primero}%,apellidos.ilike.%${resto}%)`,
          `and(nombres.ilike.%${resto}%,apellidos.ilike.%${primero}%)`
        )
      }
      consulta = consulta.or(alternativas.join(','))
    }
  }

  const filtroEstado = normalizarMayusculas(estadoRunt)
  const offset = (pagina - 1) * porPagina
  const consultasPorLote = filtroEstado ? 200 : porPagina + 1
  const resultados = []
  let desde = filtroEstado ? 0 : offset
  let coincidencias = 0
  let hayMas = false
  let total = null
  const consultaOrdenada = consulta
    .order('fecha_matricula', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  // Sin filtro de estado, PostgREST pagina directamente en el servidor.
  // Con estado derivado, se recorren lotes hasta hallar la página
  // solicitada y un resultado adicional para comprobar "Siguiente".
  while (true) {
    const { data, error, count } = await (filtroEstado
      ? consultaOrdenada.range(desde, desde + consultasPorLote - 1)
      : consultaOrdenada.range(desde, desde + consultasPorLote - 1))
    if (error) throw new Error('No fue posible consultar las matrículas: ' + error.message)
    if (!filtroEstado) total = count
    const registros = Array.isArray(data) ? data : []
    if (!registros.length) break

    const ids = registros.map(registro => registro.id)
    const controlesRunt = await obtenerControlesRuntExpediente(supabase, ids)
    const mapaRunt = construirMapaRuntActual(controlesRunt)
    const { data: continuaciones, error: errorContinuaciones } = await supabase
      .from('matriculas_continuaciones')
      .select('matricula_id,created_at')
      .in('matricula_id', ids)
    if (errorContinuaciones) {
      throw new Error('No fue posible consultar continuaciones: ' + errorContinuaciones.message)
    }
    const mapaContinuaciones = new Map()
    for (const item of continuaciones || []) {
      const key = String(item.matricula_id)
      if (!mapaContinuaciones.has(key)) mapaContinuaciones.set(key, [])
      mapaContinuaciones.get(key).push(item)
    }
    for (const registro of registros) {
      const runt = mapaRunt.get(String(registro.id)) || null
      const estado = estadoConContinuacionPendiente(
        calcularEstadoOperativoRunt(runt), runt,
        mapaContinuaciones.get(String(registro.id)) || []
      )
      if (filtroEstado && estado.estado !== filtroEstado) continue
      if (filtroEstado && coincidencias++ < offset) continue
      if (resultados.length === porPagina) {
        hayMas = true
        break
      }
      resultados.push({
        ...registro,
        estado_runt: estado,
        nombre_completo: [registro.nombres, registro.apellidos].filter(Boolean).join(' ').trim(),
        categoria: obtenerCategoriaRegistro(registro),
      })
    }
    if (hayMas || !filtroEstado) {
      if (!filtroEstado) hayMas = total != null ? offset + resultados.length < total : registros.length > porPagina
      break
    }
    desde += registros.length
    if (registros.length < consultasPorLote) break
  }
  return { registros: resultados, hayMas, total }
}

// =========================================================
// RESUMEN DE MATRÍCULAS POR CATEGORÍA
// =========================================================

async function obtenerResumenMatriculas({
  supabase,
  fechaInicio,
  fechaFin,
}) {
  let consulta =
    supabase
      .from(
        'aprendices'
      )
      .select(
        'categorias'
      )

  if (
    fechaInicio
  ) {
    consulta =
      consulta.gte(
        'fecha_matricula',
        fechaInicio
      )
  }

  if (
    fechaFin
  ) {
    consulta =
      consulta.lte(
        'fecha_matricula',
        fechaFin
      )
  }

  const {
    data,
    error,
  } =
    await consulta

  if (
    error
  ) {
    throw new Error(
      `No fue posible consultar el resumen de matrículas: ${error.message}`
    )
  }

  const conteos = {}

  for (
    const registro of
      (
        Array.isArray(
          data
        )
          ? data
          : []
      )
  ) {
    const categorias =
      limpiarCategorias(
        registro?.categorias
      )

    for (
      const categoria of
        categorias
    ) {
      conteos[categoria] =
        (
          conteos[categoria] ||
          0
        ) + 1
    }
  }

  return conteos
}

// =========================================================
// CONTROLES EXTERNOS PARA EXPEDIENTE
// =========================================================

async function obtenerControlesRuntExpediente(
  supabase,
  matriculaIds
) {
  if (
    !Array.isArray(
      matriculaIds
    ) ||
    matriculaIds.length ===
      0
  ) {
    return []
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_runt'
      )
      .select(`
        id,
        matricula_id,
        numero_proceso,
        estado_verificacion,
        resultado_verificacion,
        fecha_verificacion,
        usuario_verificacion,
        estado_registro,
        fecha_registro,
        estado_certificacion,
        fecha_certificacion,
        categoria,
        created_at
      `)
      .in(
        'matricula_id',
        matriculaIds
      )
      .order(
        'numero_proceso',
        {
          ascending:
            false,
        }
      )
      .order(
        'created_at',
        {
          ascending:
            false,
        }
      )

  if (
    error
  ) {
    throw new Error(
      `No fue posible consultar los controles RUNT: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

async function obtenerControlesSicovExpediente(
  supabase,
  matriculaIds
) {
  if (
    !Array.isArray(
      matriculaIds
    ) ||
    matriculaIds.length ===
      0
  ) {
    return []
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_sicov'
      )
      .select(`
        id,
        matricula_id,
        categoria,
        estado_registro,
        fecha_registro,
        usuario_registro,
        estado_certificacion,
        fecha_certificacion,
        usuario_certificacion,
        observaciones,
        created_at
      `)
      .in(
        'matricula_id',
        matriculaIds
      )

  if (
    error
  ) {
    console.error(
      'Error consultando Control SICOV para expediente:',
      error
    )

    return []
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

async function obtenerControlesSietExpediente(
  supabase,
  matriculaIds
) {
  if (
    !Array.isArray(
      matriculaIds
    ) ||
    matriculaIds.length ===
      0
  ) {
    return []
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_siet'
      )
      .select(`
        id,
        matricula_id,
        consecutivo,
        documento,
        categoria,
        estado,
        fecha_registro,
        usuario_registro,
        fecha_certificacion,
        usuario_certificacion,
        observaciones,
        created_at
      `)
      .in(
        'matricula_id',
        matriculaIds
      )

  if (
    error
  ) {
    console.error(
      'Error consultando Control SIET para expediente:',
      error
    )

    return []
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// =========================================================
// MAPAS
// =========================================================

function construirMapaRuntActual(
  controles
) {
  const mapa =
    new Map()

  for (
    const control of
      (
        Array.isArray(
          controles
        )
          ? controles
          : []
      )
  ) {
    const key =
      String(
        control.matricula_id
      )

    const existente =
      mapa.get(
        key
      )

    if (
      !existente
    ) {
      mapa.set(
        key,
        control
      )

      continue
    }

    const proceso =
      Number(
        control.numero_proceso ||
        1
      )

    const procesoExistente =
      Number(
        existente.numero_proceso ||
        1
      )

    if (
      proceso >
      procesoExistente
    ) {
      mapa.set(
        key,
        control
      )
    }
  }

  return mapa
}

function construirMapaSicov(
  controles
) {
  return new Map(
    (
      Array.isArray(
        controles
      )
        ? controles
        : []
    ).map(
      control => [
        String(
          control.matricula_id
        ),
        control,
      ]
    )
  )
}

function construirMapaSiet(
  controles
) {
  return new Map(
    (
      Array.isArray(
        controles
      )
        ? controles
        : []
    ).map(
      control => [
        String(
          control.matricula_id
        ),
        control,
      ]
    )
  )
}

// =========================================================
// CONSTRUIR EXPEDIENTE
// =========================================================

async function construirExpediente(
  supabase,
  historial
) {
  const registros =
    Array.isArray(
      historial
    )
      ? historial
      : []

  if (
    registros.length ===
    0
  ) {
    return {
      aprendiz:
        null,

      procesos_activos:
        [],

      historial_finalizado:
        [],

      matriculas:
        [],

      total_matriculas:
        0,
    }
  }

  const ultimo =
    registros[0]

  const aprendiz = {
    tipo_doc:
      ultimo?.tipo_doc ||
      '',

    documento:
      ultimo?.documento ||
      '',

    lugar_expedicion:
      ultimo?.lugar_expedicion ||
      '',

    genero:
      ultimo?.genero ||
      '',

    nombres:
      ultimo?.nombres ||
      '',

    apellidos:
      ultimo?.apellidos ||
      '',

    nombre_completo:
      [
        ultimo?.nombres,
        ultimo?.apellidos,
      ]
        .filter(
          Boolean
        )
        .join(
          ' '
        )
        .trim(),

    fecha_nacimiento:
      ultimo?.fecha_nacimiento ||
      '',

    celular:
      ultimo?.celular ||
      '',

    correo:
      ultimo?.correo ||
      '',

    direccion:
      ultimo?.direccion ||
      '',

    barrio:
      ultimo?.barrio ||
      '',

    ciudad:
      ultimo?.ciudad ||
      '',

    estado_civil:
      ultimo?.estado_civil ||
      '',

    ocupacion:
      ultimo?.ocupacion ||
      '',

    eps:
      ultimo?.eps ||
      '',

    estrato:
      ultimo?.estrato ??
      '',

    nivel_educativo:
      ultimo?.nivel_educativo ||
      '',

    acudi_nombres:
      ultimo?.acudi_nombres ||
      '',

    acudi_apellidos:
      ultimo?.acudi_apellidos ||
      '',

    acudi_tipo_doc:
      ultimo?.acudi_tipo_doc ||
      '',

    acudi_documento:
      ultimo?.acudi_documento ||
      '',

    acudi_celular:
      ultimo?.acudi_celular ||
      '',

    acudi_direccion:
      ultimo?.acudi_direccion ||
      '',

    acudi_correo:
      ultimo?.acudi_correo ||
      '',

    emergencia_nombre:
      ultimo?.emergencia_nombre ||
      '',

    emergencia_celular:
      ultimo?.emergencia_celular ||
      '',
  }

  const matriculaIds =
    registros
      .map(
        registro =>
          registro.id
      )
      .filter(
        Boolean
      )

  const [
    controlesRunt,
    controlesSicov,
    controlesSiet,
  ] =
    await Promise.all([
      obtenerControlesRuntExpediente(
        supabase,
        matriculaIds
      ),

      obtenerControlesSicovExpediente(
        supabase,
        matriculaIds
      ),

      obtenerControlesSietExpediente(
        supabase,
        matriculaIds
      ),
    ])

  const mapaRunt =
    construirMapaRuntActual(
      controlesRunt
    )

  // Historial administrativo de continuaciones, sin crear nuevas matriculas.
  const { data: continuaciones, error: errorContinuaciones } = await supabase
    .from('matriculas_continuaciones')
    .select('id,matricula_id,fecha_continuacion,motivo,observaciones,registrado_por,created_at')
    .in('matricula_id', matriculaIds)
    .order('fecha_continuacion', { ascending: false })
  if (errorContinuaciones) {
    throw new Error('No fue posible consultar las continuaciones: ' + errorContinuaciones.message)
  }
  const continuacionesPorMatricula = new Map()
  for (const continuacion of continuaciones || []) {
    const id = String(continuacion.matricula_id)
    if (!continuacionesPorMatricula.has(id)) continuacionesPorMatricula.set(id, [])
    continuacionesPorMatricula.get(id).push(continuacion)
  }

  const mapaSicov =
    construirMapaSicov(
      controlesSicov
    )

  const mapaSiet =
    construirMapaSiet(
      controlesSiet
    )

  const matriculas =
    registros.map(
      registro => {
        const runt =
          mapaRunt.get(
            String(
              registro.id
            )
          ) ||
          null

        const sicov =
          mapaSicov.get(
            String(
              registro.id
            )
          ) ||
          null

        const siet =
          mapaSiet.get(
            String(
              registro.id
            )
          ) ||
          null

        return {
          id:
            registro.id,

          consecutivo:
            registro.consecutivo ||
            '',

          fecha_matricula:
            registro.fecha_matricula ||
            '',

          categoria:
            obtenerCategoriaRegistro(
              registro
            ),

          categorias:
            Array.isArray(
              registro?.categorias
            )
              ? registro.categorias
              : [],

          origen_matricula:
            normalizarMayusculas(
              registro.origen_matricula
            ) ||
            'DIRECTO',

          convenio_id:
            registro.convenio_id ??
            null,

          convenio:
            registro.convenio ||
            '',

          estado:
            registro.estado ||
            '',

          created_at:
            registro.created_at ||
            '',

          finalizada:
            esMatriculaFinalizada(
              registro.estado
            ),

          estado_runt:
            estadoConContinuacionPendiente(
              calcularEstadoOperativoRunt(runt),
              runt,
              continuacionesPorMatricula.get(String(registro.id)) || []
            ),

          continuaciones:
            continuacionesPorMatricula.get(String(registro.id)) || [],

          procesos_runt:
            controlesRunt
              .filter(control => String(control.matricula_id) === String(registro.id))
              .map(control => ({
                id: control.id,
                created_at: control.created_at,
                numero_proceso: control.numero_proceso || 1,
                fecha_verificacion: control.fecha_verificacion || null,
                resultado_verificacion: control.resultado_verificacion || null,
                estado_registro: control.estado_registro || 'PENDIENTE',
                fecha_registro: control.fecha_registro || null,
                estado_certificacion: control.estado_certificacion || 'PENDIENTE',
                fecha_certificacion: control.fecha_certificacion || null,
                vigencia: calcularEstadoOperativoRunt(control),
              }))
              .sort((a, b) => b.numero_proceso - a.numero_proceso),

          control_runt:
            runt
              ? {
                  id:
                    runt.id,

                  numero_proceso:
                    runt.numero_proceso ||
                    1,

                  estado_verificacion:
                    runt.estado_verificacion ||
                    'PENDIENTE',

                  resultado_verificacion:
                    runt.resultado_verificacion ||
                    'PENDIENTE',

                  fecha_verificacion:
                    runt.fecha_verificacion ||
                    null,

                  usuario_verificacion:
                    runt.usuario_verificacion ||
                    null,

                  estado_registro:
                    runt.estado_registro ||
                    'PENDIENTE',

                  fecha_registro:
                    runt.fecha_registro ||
                    null,

                  estado_certificacion:
                    runt.estado_certificacion ||
                    'PENDIENTE',

                  fecha_certificacion:
                    runt.fecha_certificacion ||
                    null,
                }
              : null,

          control_sicov:
            sicov
              ? {
                  id:
                    sicov.id,

                  estado_registro:
                    sicov.estado_registro ||
                    'PENDIENTE',

                  fecha_registro:
                    sicov.fecha_registro ||
                    null,

                  usuario_registro:
                    sicov.usuario_registro ||
                    null,

                  estado_certificacion:
                    sicov.estado_certificacion ||
                    'PENDIENTE',

                  fecha_certificacion:
                    sicov.fecha_certificacion ||
                    null,

                  usuario_certificacion:
                    sicov.usuario_certificacion ||
                    null,
                }
              : null,

          control_siet:
            siet
              ? {
                  id:
                    siet.id,

                  estado:
                    siet.estado ||
                    'PENDIENTE',

                  fecha_registro:
                    siet.fecha_registro ||
                    null,

                  usuario_registro:
                    siet.usuario_registro ||
                    null,

                  fecha_certificacion:
                    siet.fecha_certificacion ||
                    null,

                  usuario_certificacion:
                    siet.usuario_certificacion ||
                    null,

                  observaciones:
                    siet.observaciones ||
                    null,
                }
              : null,
        }
      }
    )

  return {
    aprendiz,

    // Compatibilidad de expediente: solo clasificar registros que tengan
    // un estado legado EXPRESO; NULL histórico no implica activo.
    procesos_activos:
      matriculas.filter(matricula => matricula.estado === 'ACTIVO'),

    historial_finalizado:
      matriculas.filter(matricula => matricula.estado === 'CERTIFICADO'),

    matriculas,

    total_matriculas:
      matriculas.length,
  }
}

// =========================================================
// VALIDAR OBLIGATORIOS
// =========================================================

function validarObligatorios(
  body
) {
  const obligatorios = [
    'tipo_doc',
    'documento',
    'nombres',
    'apellidos',
    'fecha_nacimiento',
    'genero',
    // Información complementaria: obligatoria para nuevas matrículas.
    'estado_civil',
    'ocupacion',
    'eps',
    'estrato',
    'nivel_educativo',
  ]

  return obligatorios.filter(
    campo =>
      !normalizarTexto(
        body?.[campo]
      )
  )
}

// =========================================================
// PAYLOAD BASE APRENDIZ
// =========================================================

function construirPayloadBase(
  body,
  {
    origenMatricula,
    convenioSeleccionado,
  }
) {
  return {
    tipo_doc:
      normalizarMayusculas(
        body.tipo_doc
      ),

    documento:
      normalizarTexto(
        body.documento
      ),

    lugar_expedicion:
      normalizarMayusculas(
        body.lugar_expedicion
      ),

    genero:
      normalizarMayusculas(
        body.genero
      ),

    nombres:
      normalizarMayusculas(
        body.nombres
      ),

    apellidos:
      normalizarMayusculas(
        body.apellidos
      ),

    fecha_nacimiento:
      body.fecha_nacimiento ||
      null,

    celular:
      normalizarTexto(
        body.celular
      ),

    correo:
      normalizarCorreo(
        body.correo
      ),

    direccion:
      normalizarMayusculas(
        body.direccion
      ),

    barrio:
      normalizarMayusculas(
        body.barrio
      ),

    ciudad:
      normalizarMayusculas(
        body.ciudad
      ),

    estado_civil:
      normalizarMayusculas(
        body.estado_civil
      ),

    ocupacion:
      normalizarMayusculas(
        body.ocupacion
      ),

    eps:
      normalizarMayusculas(
        body.eps
      ),

    estrato:
      toIntOrNull(
        body.estrato
      ),

    nivel_educativo:
      normalizarMayusculas(
        body.nivel_educativo
      ),

    origen_matricula:
      origenMatricula,

    convenio_id:
      origenMatricula ===
      'CONVENIO'
        ? convenioSeleccionado
            ?.id ||
          null
        : null,

    // =====================================================
    // TEMPORAL
    // Se conserva mientras otras pantallas usan esta columna.
    // =====================================================

    convenio:
      origenMatricula ===
      'CONVENIO'
        ? convenioSeleccionado
            ?.nombre ||
          ''
        : '',

    acudi_nombres:
      normalizarMayusculas(
        body.acudi_nombres
      ),

    acudi_apellidos:
      normalizarMayusculas(
        body.acudi_apellidos
      ),

    acudi_tipo_doc:
      normalizarMayusculas(
        body.acudi_tipo_doc
      ),

    acudi_documento:
      normalizarTexto(
        body.acudi_documento
      ),

    acudi_celular:
      normalizarTexto(
        body.acudi_celular
      ),

    acudi_direccion:
      normalizarMayusculas(
        body.acudi_direccion
      ),

    acudi_correo:
      normalizarCorreo(
        body.acudi_correo
      ),

    emergencia_nombre:
      normalizarMayusculas(
        body.emergencia_nombre
      ),

    emergencia_celular:
      normalizarTexto(
        body.emergencia_celular
      ),

    estado:
      'ACTIVO',
  }
}

// =========================================================
// INFORMACIÓN FINANCIERA
// =========================================================
//
// IMPORTANTE:
//
// Ya NO existe categoria_examen_medico.
//
// 1 categoría:
//
// CURSO A2
// EXAMEN MEDICO A2
//
// 2 categorías:
//
// CURSO A2
// CURSO C1
// EXAMEN MEDICO A2 + C1
//
// El examen tiene UN ÚNICO valor.
// =========================================================

function validarInformacionFinanciera(
  body,
  categorias,
  permitirPendiente = false
) {
  const valoresCurso =
    Array.isArray(
      body?.valores_curso
    )
      ? body.valores_curso
      : []

  const mapaValores =
    new Map()

  for (
    const item of
      valoresCurso
  ) {
    const categoria =
      normalizarMayusculas(
        item?.categoria
      )

    const valor = permitirPendiente && Number(item?.valor) === 0
      ? 0
      : toNumeroPositivoOrNull(item?.valor)

    if (
      CATS_VALIDAS_GENERALES.has(
        categoria
      ) &&
      valor !== null
    ) {
      mapaValores.set(
        categoria,
        valor
      )
    }
  }

  for (
    const categoria of
      categorias
  ) {
    if (
      !mapaValores.has(
        categoria
      )
    ) {
      return {
        ok:
          false,

        message:
          `Debe indicar un valor válido para el curso categoría ${categoria}.`,
      }
    }
  }

  const incluyeExamenMedico =
    body?.incluye_examen_medico ===
    true

  let valorExamenMedico =
    null

  if (
    incluyeExamenMedico
  ) {
    valorExamenMedico =
      toNumeroPositivoOrNull(
        body?.valor_examen_medico
      )

    if (
      valorExamenMedico ===
      null
    ) {
      return {
        ok:
          false,

        message:
          'Debe indicar un valor válido para el examen médico.',
      }
    }
  }

  let totalCursos =
    0

  for (
    const categoria of
      categorias
  ) {
    totalCursos +=
      Number(
        mapaValores.get(
          categoria
        ) ||
        0
      )
  }

  const valorTotal =
    totalCursos +
    (
      incluyeExamenMedico
        ? Number(
            valorExamenMedico ||
            0
          )
        : 0
    )

  return {
    ok:
      true,

    mapaValores,

    incluyeExamenMedico,

    valorExamenMedico,

    totalCursos,

    valorTotal,
  }
}

// =========================================================
// CREAR RUNT
// =========================================================

async function crearControlesRunt(
  supabase,
  matriculas,
  body
) {
  if (
    !Array.isArray(
      matriculas
    ) ||
    matriculas.length ===
      0
  ) {
    return []
  }

  // La matrícula crea únicamente la tarea pendiente de Control RUNT.
  // Nunca aceptar una verificación enviada desde el formulario de inscripción.
  const estadoVerificacion = 'PENDIENTE'
  const resultadoVerificacion = null
  const usuarioVerificacion = null
  const fechaVerificacion = null

  const controles =
    matriculas.map(
      matricula => ({
        matricula_id:
          matricula.id,

        consecutivo:
          normalizarTexto(
            matricula.consecutivo
          ),

        documento:
          normalizarTexto(
            matricula.documento
          ),

        categoria:
          obtenerCategoriaRegistro(
            matricula
          ),

        numero_proceso:
          1,

        control_runt_anterior_id:
          body?._repeticion_control_anterior_id || null,

        motivo_reproceso:
          body?._repeticion_control_anterior_id
            ? 'NUEVA MATRÍCULA POR REPETICIÓN. Matrícula anterior ID '+body._repeticion_matricula_anterior_id
            : null,

        fecha_reinicio:
          null,

        estado_verificacion:
          estadoVerificacion,

        resultado_verificacion:
          resultadoVerificacion,

        fecha_verificacion:
          fechaVerificacion,

        usuario_verificacion:
          usuarioVerificacion,

        estado_registro:
          'PENDIENTE',

        fecha_registro:
          null,

        usuario_registro:
          null,

        estado_certificacion:
          'PENDIENTE',

        fecha_certificacion:
          null,

        usuario_certificacion:
          null,

        observaciones:
          null,
      })
    )

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_runt'
      )
      .insert(
        controles
      )
      .select(`
        id,
        matricula_id,
        consecutivo,
        documento,
        categoria,
        numero_proceso,
        estado_verificacion,
        resultado_verificacion,
        fecha_verificacion,
        usuario_verificacion,
        estado_registro,
        estado_certificacion
      `)

  if (
    error
  ) {
    throw new Error(
      `No fue posible crear el Control RUNT: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// =========================================================
// CREAR SICOV
// =========================================================

async function crearControlesSicov(
  supabase,
  matriculas
) {
  if (
    !Array.isArray(
      matriculas
    ) ||
    matriculas.length ===
      0
  ) {
    return []
  }

  const controles =
    matriculas.map(
      matricula => ({
        matricula_id:
          matricula.id,

        consecutivo:
          normalizarTexto(
            matricula.consecutivo
          ),

        documento:
          normalizarTexto(
            matricula.documento
          ),

        categoria:
          obtenerCategoriaRegistro(
            matricula
          ),

        estado_registro:
          'PENDIENTE',

        fecha_registro:
          null,

        usuario_registro:
          null,

        estado_certificacion:
          'PENDIENTE',

        fecha_certificacion:
          null,

        usuario_certificacion:
          null,

        observaciones:
          null,
      })
    )

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_sicov'
      )
      .insert(
        controles
      )
      .select(`
        id,
        matricula_id,
        consecutivo,
        documento,
        categoria,
        estado_registro,
        estado_certificacion
      `)

  if (
    error
  ) {
    throw new Error(
      `No fue posible crear el Control SICOV: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// =========================================================
// CREAR SIET
// =========================================================

async function crearControlesSiet(
  supabase,
  matriculas
) {
  if (
    !Array.isArray(
      matriculas
    ) ||
    matriculas.length ===
      0
  ) {
    return []
  }

  const controles =
    matriculas.map(
      matricula => ({
        matricula_id:
          matricula.id,

        consecutivo:
          normalizarTexto(
            matricula.consecutivo
          ),

        documento:
          normalizarTexto(
            matricula.documento
          ),

        categoria:
          obtenerCategoriaRegistro(
            matricula
          ),

        estado:
          'PENDIENTE',

        fecha_registro:
          null,

        usuario_registro:
          null,

        fecha_certificacion:
          null,

        usuario_certificacion:
          null,

        observaciones:
          null,
      })
    )

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'control_siet'
      )
      .insert(
        controles
      )
      .select(`
        id,
        matricula_id,
        consecutivo,
        documento,
        categoria,
        estado,
        fecha_registro,
        usuario_registro,
        fecha_certificacion,
        usuario_certificacion
      `)

  if (
    error
  ) {
    throw new Error(
      `No fue posible crear el Control SIET: ${error.message}`
    )
  }

  return Array.isArray(
    data
  )
    ? data
    : []
}

// =========================================================
// OBTENER CONCEPTO CAJA
// =========================================================

async function obtenerConceptoCaja(
  supabase,
  nombre
) {
  const nombreNormalizado =
    normalizarMayusculas(
      nombre
    )

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'conceptos_caja'
      )
      .select(`
        id,
        nombre,
        naturaleza,
        activo
      `)
      .ilike(
        'nombre',
        nombreNormalizado
      )
      .eq(
        'activo',
        true
      )
      .limit(
        1
      )

  if (
    error
  ) {
    throw new Error(
      `No fue posible consultar el concepto ${nombreNormalizado}: ${error.message}`
    )
  }

  const concepto =
    Array.isArray(
      data
    ) &&
    data.length >
      0
      ? data[0]
      : null

  if (
    !concepto
  ) {
    throw new Error(
      `No existe un concepto de Caja activo llamado ${nombreNormalizado}.`
    )
  }

  if (
    ![
      'INGRESO',
      'AMBOS',
    ].includes(
      normalizarMayusculas(
        concepto.naturaleza
      )
    )
  ) {
    throw new Error(
      `El concepto ${nombreNormalizado} no está configurado como ingreso.`
    )
  }

  return concepto
}

// =========================================================
// CREAR OBLIGACIÓN ÚNICA + DETALLES
// =========================================================

async function crearObligacionInicialCaja({
  supabase,
  matriculas,
  body,
  origenMatricula,
  convenioSeleccionado,
  descripcionContinuacion = null,
  permitirPendiente = false,
}) {
  if (
    !Array.isArray(
      matriculas
    ) ||
    matriculas.length ===
      0
  ) {
    throw new Error(
      'No existen matrículas para crear la obligación financiera.'
    )
  }

  const categorias =
    matriculas
      .map(
        matricula =>
          obtenerCategoriaRegistro(
            matricula
          )
      )
      .filter(
        Boolean
      )

  const validacion =
    validarInformacionFinanciera(
      body,
      categorias,
      permitirPendiente
    )

  if (
    !validacion.ok
  ) {
    throw new Error(
      validacion.message
    )
  }

  const conceptoCurso =
    await obtenerConceptoCaja(
      supabase,
      'CURSO'
    )

  let conceptoExamen =
    null

  if (
    validacion
      .incluyeExamenMedico
  ) {
    conceptoExamen =
      await obtenerConceptoCaja(
        supabase,
        'EXAMEN MEDICO'
      )
  }

  const documento =
    normalizarTexto(
      matriculas[0]
        ?.documento
    )

  const usuario =
    normalizarTexto(
      body?.usuario
    ) ||
    normalizarTexto(
      body?.runt_usuario_verificacion
    ) ||
    null

  const observaciones =
    normalizarTexto(
      body?.observaciones_financieras
    ) ||
    null

  const categoriasTexto =
    categorias.join(
      ' + '
    )

  const descripcionCuenta = descripcionContinuacion ||
    (categorias.length > 0
      ? `OBLIGACIÓN MATRÍCULA ${categoriasTexto}`
      : 'OBLIGACIÓN DE MATRÍCULA')

  // =======================================================
  // CABECERA ÚNICA
  // =======================================================

  const {
    data:
      cuenta,

    error:
      errorCuenta,
  } =
    await supabase
      .from(
        'cuentas_aprendiz'
      )
      .insert({
        documento,

        convenio_id:
          origenMatricula ===
          'CONVENIO'
            ? convenioSeleccionado
                ?.id ||
              null
            : null,

        descripcion:
          descripcionCuenta,

        valor_total:
          validacion
            .valorTotal,

        estado:
          'PENDIENTE',

        origen_pago:
          origenMatricula ===
          'CONVENIO'
            ? 'CONVENIO'
            : 'DIRECTO',

        origen_matricula:
          origenMatricula,

        observaciones,

        creado_por:
          usuario,
      })
      .select(`
        id,
        documento,
        convenio_id,
        descripcion,
        valor_total,
        estado,
        origen_pago,
        origen_matricula,
        observaciones,
        creado_por,
        fecha_creacion,
        created_at
      `)
      .single()

  if (
    errorCuenta
  ) {
    throw new Error(
      `No fue posible crear la obligación de Caja: ${errorCuenta.message}`
    )
  }

  if (
    !cuenta?.id
  ) {
    throw new Error(
      'No se obtuvo el identificador de la obligación creada.'
    )
  }

  // =======================================================
  // DETALLES
  // =======================================================

  const detalles = []

  // =======================================================
  // CURSO POR CATEGORÍA
  // =======================================================

  for (
    const matricula of
      matriculas
  ) {
    const categoria =
      obtenerCategoriaRegistro(
        matricula
      )

    const valor =
      validacion
        .mapaValores
        .get(
          categoria
        )

    if (valor === undefined || valor === null) {
      await supabase
        .from(
          'cuentas_aprendiz'
        )
        .delete()
        .eq(
          'id',
          cuenta.id
        )

      throw new Error(
        `No se encontró el valor financiero correspondiente a ${categoria}.`
      )
    }

    detalles.push({
      cuenta_id:
        cuenta.id,

      matricula_id:
        matricula.id,

      concepto_id:
        conceptoCurso.id,

      categorias: [
        categoria,
      ],

      descripcion:
        descripcionContinuacion || `CURSO CATEGORÍA ${categoria}`,

      valor,

      estado:
        'ACTIVO',

      creado_por:
        usuario,
    })
  }

  // =======================================================
  // EXAMEN MÉDICO
  // =======================================================
  //
  // Una categoría:
  // categorias = ['A2']
  // descripcion = EXAMEN MEDICO A2
  //
  // Dos categorías:
  // categorias = ['A2','C1']
  // descripcion = EXAMEN MEDICO A2 + C1
  //
  // UN SOLO VALOR.
  // =======================================================

  if (
    validacion
      .incluyeExamenMedico
  ) {
    detalles.push({
      cuenta_id:
        cuenta.id,

      // ===================================================
      // Se conserva la primera matrícula como referencia
      // técnica. Las categorías reales están en el arreglo.
      // ===================================================

      matricula_id:
        matriculas[0]
          ?.id ||
        null,

      concepto_id:
        conceptoExamen.id,

      categorias:
        categorias,

      descripcion:
        categorias.length >
        0
          ? `EXAMEN MEDICO ${categoriasTexto}`
          : 'EXAMEN MEDICO',

      valor:
        validacion
          .valorExamenMedico,

      estado:
        'ACTIVO',

      creado_por:
        usuario,
    })
  }

  const {
    data:
      detallesCreados,

    error:
      errorDetalles,
  } =
    await supabase
      .from(
        'cuentas_aprendiz_detalle'
      )
      .insert(
        detalles
      )
      .select(`
        id,
        cuenta_id,
        matricula_id,
        concepto_id,
        categorias,
        descripcion,
        valor,
        estado,
        creado_por,
        created_at
      `)

  if (
    errorDetalles
  ) {
    const {
      error:
        errorEliminarCuenta,
    } =
      await supabase
        .from(
          'cuentas_aprendiz'
        )
        .delete()
        .eq(
          'id',
          cuenta.id
        )

    if (
      errorEliminarCuenta
    ) {
      console.error(
        'ERROR CRÍTICO eliminando obligación incompleta:',
        errorEliminarCuenta
      )
    }

    throw new Error(
      `No fue posible crear el detalle de la obligación: ${errorDetalles.message}`
    )
  }

  const listaDetalles =
    Array.isArray(
      detallesCreados
    )
      ? detallesCreados
      : []

  if (
    listaDetalles.length !==
    detalles.length
  ) {
    await supabase
      .from(
        'cuentas_aprendiz'
      )
      .delete()
      .eq(
        'id',
        cuenta.id
      )

    throw new Error(
      'No se crearon correctamente todos los detalles de la obligación.'
    )
  }

  // =======================================================
  // VALIDAR SUMA
  // =======================================================

  const totalDetalles =
    listaDetalles.reduce(
      (
        total,
        detalle
      ) =>
        total +
        Number(
          detalle.valor ||
          0
        ),
      0
    )

  const diferencia =
    Math.abs(
      Number(
        cuenta.valor_total
      ) -
      totalDetalles
    )

  if (
    diferencia >
    0.01
  ) {
    await supabase
      .from(
        'cuentas_aprendiz'
      )
      .delete()
      .eq(
        'id',
        cuenta.id
      )

    throw new Error(
      'El total de la obligación no coincide con la suma de sus detalles.'
    )
  }

  return {
    cuenta,

    detalles:
      listaDetalles,
  }
}

// =========================================================
// IDS MATRÍCULAS
// =========================================================

function obtenerIdsMatriculas(
  matriculas
) {
  return (
    Array.isArray(
      matriculas
    )
      ? matriculas
      : []
  )
    .map(
      matricula =>
        matricula?.id
    )
    .filter(
      id =>
        id !==
          null &&
        id !==
          undefined
    )
}

// =========================================================
// ROLLBACK OBLIGACIÓN CAJA
// =========================================================

async function rollbackObligacionesCaja(
  supabase,
  matriculas
) {
  const matriculaIds =
    obtenerIdsMatriculas(
      matriculas
    )

  if (
    matriculaIds.length ===
    0
  ) {
    return
  }

  const {
    data,
    error,
  } =
    await supabase
      .from(
        'cuentas_aprendiz_detalle'
      )
      .select(`
        cuenta_id,
        matricula_id
      `)
      .in(
        'matricula_id',
        matriculaIds
      )

  if (
    error
  ) {
    console.error(
      'ERROR BUSCANDO OBLIGACIONES PARA ROLLBACK:',
      error
    )

    return
  }

  const cuentaIds =
    [
      ...new Set(
        (
          Array.isArray(
            data
          )
            ? data
            : []
        )
          .map(
            detalle =>
              detalle?.cuenta_id
          )
          .filter(
            id =>
              id !==
                null &&
              id !==
                undefined
          )
      ),
    ]

  if (
    cuentaIds.length ===
    0
  ) {
    return
  }

  const {
    error:
      errorDelete,
  } =
    await supabase
      .from(
        'cuentas_aprendiz'
      )
      .delete()
      .in(
        'id',
        cuentaIds
      )

  if (
    errorDelete
  ) {
    console.error(
      'ERROR ROLLBACK CUENTAS APRENDIZ:',
      errorDelete
    )
  }
}

async function rollbackControlesSiet(
  supabase,
  matriculas
) {
  const ids =
    obtenerIdsMatriculas(
      matriculas
    )

  if (
    ids.length ===
    0
  ) {
    return
  }

  const {
    error,
  } =
    await supabase
      .from(
        'control_siet'
      )
      .delete()
      .in(
        'matricula_id',
        ids
      )

  if (
    error
  ) {
    console.error(
      'ERROR ROLLBACK CONTROL SIET:',
      error
    )
  }
}

async function rollbackControlesSicov(
  supabase,
  matriculas
) {
  const ids =
    obtenerIdsMatriculas(
      matriculas
    )

  if (
    ids.length ===
    0
  ) {
    return
  }

  const {
    error,
  } =
    await supabase
      .from(
        'control_sicov'
      )
      .delete()
      .in(
        'matricula_id',
        ids
      )

  if (
    error
  ) {
    console.error(
      'ERROR ROLLBACK CONTROL SICOV:',
      error
    )
  }
}

async function rollbackControlesRunt(
  supabase,
  matriculas
) {
  const ids =
    obtenerIdsMatriculas(
      matriculas
    )

  if (
    ids.length ===
    0
  ) {
    return
  }

  const {
    error,
  } =
    await supabase
      .from(
        'control_runt'
      )
      .delete()
      .in(
        'matricula_id',
        ids
      )

  if (
    error
  ) {
    console.error(
      'ERROR ROLLBACK CONTROL RUNT:',
      error
    )
  }
}

async function rollbackMatriculas(
  supabase,
  matriculas
) {
  const ids =
    obtenerIdsMatriculas(
      matriculas
    )

  if (
    ids.length ===
    0
  ) {
    return
  }

  const {
    error,
  } =
    await supabase
      .from(
        'aprendices'
      )
      .delete()
      .in(
        'id',
        ids
      )

  if (
    error
  ) {
    console.error(
      'ERROR CRÍTICO: No se pudo realizar rollback de matrículas:',
      error
    )
  }
}

// =========================================================
// ROLLBACK COMPLETO
// =========================================================

async function rollbackProcesoMatricula(
  supabase,
  matriculas
) {
  if (
    !supabase ||
    !Array.isArray(
      matriculas
    ) ||
    matriculas.length ===
      0
  ) {
    return
  }

  await rollbackObligacionesCaja(
    supabase,
    matriculas
  )

  await rollbackControlesSiet(
    supabase,
    matriculas
  )

  await rollbackControlesSicov(
    supabase,
    matriculas
  )

  await rollbackControlesRunt(
    supabase,
    matriculas
  )

  await rollbackMatriculas(
    supabase,
    matriculas
  )
}

// =========================================================
// GET
// =========================================================

export async function GET(
  request
) {
  try {
    const {
      supabaseAdmin,
      empresa,
    } =
      await obtenerSupabaseAdminEmpresaDesdeRequest(
        request
      )

    const supabase =
      supabaseAdmin

    const {
      searchParams,
    } =
      new URL(
        request.url
      )

    const recurso =
      normalizarTexto(
        searchParams.get(
          'recurso'
        )
      ).toLowerCase()

    // =====================================================
    // CONTINUACIONES DE LA MATRÍCULA ORIGINAL
    // =====================================================
    if (recurso === 'continuaciones') {
      const matriculaId = Number(searchParams.get('matricula_id'))
      if (!Number.isSafeInteger(matriculaId) || matriculaId <= 0) {
        return NextResponse.json({status:'error',message:'Matrícula inválida.'},{status:400})
      }
      const { data, error } = await supabase.from('matriculas_continuaciones')
        .select('id,matricula_id,fecha_continuacion,motivo,observaciones,registrado_por,created_at')
        .eq('matricula_id', matriculaId)
        .order('fecha_continuacion',{ascending:false})
        .order('id',{ascending:false})
      if (error) throw new Error('No fue posible consultar las continuaciones: ' + error.message)
      return NextResponse.json({status:'success',data:data||[]})
    }

    // =====================================================
    // CONVENIOS
    // =====================================================

    if (recurso === 'origenes') {
      const { data, error } = await supabase.from('convenios')
        .select('id,nombre')
        .eq('activo', true)
        .order('nombre', { ascending: true })
      if (error) throw new Error('No fue posible consultar los orígenes: ' + error.message)
      return NextResponse.json({ status: 'success', data: data || [] })
    }

    if (
      recurso ===
      'convenios'
    ) {
      const convenios =
        await obtenerConvenios(
          supabase
        )

      return NextResponse.json({
        status:
          'success',

        data:
          convenios,

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      })
    }

    // =====================================================
    // HISTORIAL
    // =====================================================

    if (
      recurso ===
      'historial'
    ) {
      const documento =
        normalizarTexto(
          searchParams.get(
            'documento'
          )
        )

      if (
        !documento
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'El documento es obligatorio.',
          },
          {
            status:
              400,
          }
        )
      }

      const historial =
        await obtenerHistorial(
          supabase,
          documento
        )
      const habilitacion=await historialHabilitadoMatricula(supabase,historial)
      const restriccionNuevaMatricula = await verificarCertificacionHistorial(supabase, habilitacion.historico)
      restriccionNuevaMatricula.matriculas_no_cursadas=[...habilitacion.excluidas]
      restriccionNuevaMatricula.repeticiones_autorizadas=[...habilitacion.repetibles.keys()]
      restriccionNuevaMatricula.categorias_bloqueadas = categoriasBloqueadasPorPendientes(
        restriccionNuevaMatricula.pendientes,
        extraerCategoriasHistorial(habilitacion.historico)
      )
      restriccionNuevaMatricula.bloqueada = restriccionNuevaMatricula.categorias_bloqueadas.length > 0

      // El modal informa el estado del último proceso RUNT de cada matrícula.
      // No deducir certificación ni vencimiento por la fecha de matrícula.
      const controlesHistorial = historial.length
        ? await obtenerControlesRuntExpediente(supabase, historial.map(item => item.id))
        : []
      const mapaRuntHistorial = construirMapaRuntActual(controlesHistorial)
      let continuacionesHistorial = []
      if (historial.length) {
        const { data, error } = await supabase
          .from('matriculas_continuaciones')
          .select('matricula_id,created_at')
          .in('matricula_id', historial.map(item => item.id))
        if (error) throw new Error('No fue posible consultar las continuaciones: ' + error.message)
        continuacionesHistorial = data || []
      }
      const historialConEstado = historial.map(item => {
        const control = mapaRuntHistorial.get(String(item.id)) || null
        const continuaciones = continuacionesHistorial.filter(c => String(c.matricula_id) === String(item.id))
        return {
          ...item,
          declarada_no_cursada:habilitacion.excluidas.has(Number(item.id)),
          repeticion_autorizada:habilitacion.repetibles.has(Number(item.id)),
          estado_runt: estadoConContinuacionPendiente(
            calcularEstadoOperativoRunt(control), control, continuaciones
          ),
        }
      })

      return NextResponse.json({
        status:
          'success',

        restriccion_nueva_matricula: restriccionNuevaMatricula,

        data:
          historialConEstado,

        latest:
          historial.length >
          0
            ? historial[0]
            : null,

        total:
          historial.length,

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      })
    }

    // =====================================================
    // EXPEDIENTE
    // =====================================================

    if (
      recurso ===
      'expediente'
    ) {
      const documento =
        normalizarTexto(
          searchParams.get(
            'documento'
          )
        )

      if (
        !documento
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'El documento es obligatorio para consultar el expediente.',
          },
          {
            status:
              400,
          }
        )
      }

      const historial =
        await obtenerHistorial(
          supabase,
          documento
        )

      if (
        historial.length ===
        0
      ) {
        return NextResponse.json(
          {
            status:
              'success',

            aprendiz:
              null,

            procesos_activos:
              [],

            historial_finalizado:
              [],

            matriculas:
              [],

            total_matriculas:
              0,

            message:
              'No se encontraron matrículas para este documento.',

            empresa:
              construirEmpresaRespuesta(
                empresa
              ),
          },
          {
            status:
              200,
          }
        )
      }

      const expediente =
        await construirExpediente(
          supabase,
          historial
        )

      return NextResponse.json({
        status:
          'success',

        ...expediente,

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      })
    }

    // =====================================================
    // RESUMEN POR CATEGORÍA
    // =====================================================

    if (
      recurso ===
      'resumen'
    ) {
      const fechaInicio =
        normalizarTexto(
          searchParams.get(
            'fecha_inicio'
          )
        )

      const fechaFin =
        normalizarTexto(
          searchParams.get(
            'fecha_fin'
          )
        )

      if (
        !fechaValida(
          fechaInicio
        ) ||
        !fechaValida(
          fechaFin
        )
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'El rango de fechas del resumen no es válido.',
          },
          {
            status:
              400,
          }
        )
      }

      if (
        fechaFin <
        fechaInicio
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'La fecha final no puede ser anterior a la fecha inicial.',
          },
          {
            status:
              400,
          }
        )
      }

      const resumen =
        await obtenerResumenMatriculas({
          supabase,
          fechaInicio,
          fechaFin,
        })

      return NextResponse.json({
        status:
          'success',

        data:
          resumen,

        total:
          Object.values(
            resumen
          ).reduce(
            (
              acumulado,
              cantidad
            ) =>
              acumulado +
              cantidad,
            0
          ),

        filtros: {
          fecha_inicio:
            fechaInicio,

          fecha_fin:
            fechaFin,
        },

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      })
    }

    // =====================================================
    // CONSULTAR
    // =====================================================

    if (
      recurso ===
      'consultar'
    ) {
      const q =
        normalizarTexto(
          searchParams.get(
            'q'
          )
        )

      const fechaInicio =
        normalizarTexto(
          searchParams.get(
            'fecha_inicio'
          )
        )

      const fechaFin =
        normalizarTexto(
          searchParams.get(
            'fecha_fin'
          )
        )

      const pagina = Math.max(1, Math.min(10000, Number(searchParams.get('pagina')) || 1))
      const porPagina = [25, 50, 100].includes(Number(searchParams.get('por_pagina')))
        ? Number(searchParams.get('por_pagina')) : 25
      const categoriaFiltro = normalizarMayusculas(searchParams.get('categoria'))
      const estadoRunt = normalizarMayusculas(searchParams.get('estado_runt'))
      const origen = normalizarMayusculas(searchParams.get('origen'))
      const estadosPermitidos = new Set([
        '', 'SIN_CONTROL', 'PENDIENTE_RUNT', 'EN_PROCESO',
        'POR_VENCER', 'VENCIDO', 'CERTIFICADO'
      ])
      if ((categoriaFiltro && !CATS_VALIDAS_GENERALES.has(categoriaFiltro)) ||
          !estadosPermitidos.has(estadoRunt) ||
          (origen && origen !== 'DIRECTO' && origen !== 'CONVENIO' &&
           !/^CONVENIO:[1-9][0-9]*$/.test(origen))) {
        return NextResponse.json({
          status:'error', message:'Estado u origen de matrícula no válido.'
        },{status:400})
      }

      if (
        fechaInicio &&
        !fechaValida(
          fechaInicio
        )
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'La fecha inicial no es válida.',
          },
          {
            status:
              400,
          }
        )
      }

      if (
        fechaFin &&
        !fechaValida(
          fechaFin
        )
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'La fecha final no es válida.',
          },
          {
            status:
              400,
          }
        )
      }

      if (
        fechaInicio &&
        fechaFin &&
        fechaFin <
          fechaInicio
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              'La fecha final no puede ser anterior a la fecha inicial.',
          },
          {
            status:
              400,
          }
        )
      }

      const consultaPaginada =
        await consultarAprendices({
          supabase,

          busqueda:
            q,

          fechaInicio,

          fechaFin,
          estadoRunt,
          origen,
          categoriaFiltro,
          pagina,
          porPagina,
        })

      return NextResponse.json({
        status:
          'success',

        data:
          consultaPaginada.registros,

        total:
          consultaPaginada.total,

        hay_mas:
          consultaPaginada.hayMas,

        pagina,
        por_pagina: porPagina,

        limite:
          porPagina,

        filtros: {
          q,

          fecha_inicio:
            fechaInicio,

          fecha_fin:
            fechaFin,
          estado_runt: estadoRunt,
          origen,
          categoria: categoriaFiltro,
        },

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      })
    }

    return NextResponse.json(
      {
        status:
          'error',

        message:
          'Recurso no válido.',
      },
      {
        status:
          400,
      }
    )
  } catch (
    error
  ) {
    console.error(
      'Error GET /api/admin/inscripciones/aprendices:',
      error
    )

    return respuestaError(
      error
    )
  }
}

// =========================================================
// POST
// =========================================================

export async function POST(
  request
) {
  let supabase =
    null

  let matriculasCreadas =
    []

  try {
    const body =
      await request.json()

    // =====================================================
    // EMPRESA
    // =====================================================

    const resultadoEmpresa =
      await obtenerSupabaseAdminEmpresaDesdeRequest(
        request,
        body
      )

    supabase =
      resultadoEmpresa
        .supabaseAdmin

    const empresa =
      resultadoEmpresa
        .empresa

    // =====================================================
    // ACCIÓN
    // =====================================================

    const accion =
      normalizarTexto(
        body?.accion
      ).toLowerCase()

    // =====================================================
    // AUTORIZAR UNA NUEVA MATRÍCULA POR REPETICIÓN DEL MISMO CURSO
    // Sin certificar ni reescribir el proceso RUNT histórico.
    // =====================================================
    if(accion==='autorizar_repeticion_curso'){
      const id=Number(body?.matricula_id)
      const motivo=normalizarTexto(body?.motivo)
      const usuario=normalizarTexto(body?.usuario)
      if(!Number.isSafeInteger(id)||id<=0||motivo.length<20||!usuario||
         body?.confirmacion_runt_externo!==true)
        return NextResponse.json({status:'error',
          message:'Debe confirmar la revisión del RUNT externo e indicar responsable y motivo (mínimo 20 caracteres).'}, {status:400})
      const {data:matricula,error:eMatricula}=await supabase.from('aprendices')
        .select('id,documento,consecutivo,categorias,fecha_matricula').eq('id',id).maybeSingle()
      if(eMatricula)throw eMatricula
      if(!matricula)return NextResponse.json({status:'error',message:'Matrícula no encontrada.'},{status:404})
      const cats=extraerCategoriasHistorial([matricula])
      if(cats.length!==1)return NextResponse.json({status:'error',
        message:'La autorización requiere una matrícula original de una sola categoría.'},{status:409})
      const antiguedad=Math.floor((Date.parse(fechaBogotaInscripciones()+'T00:00:00Z')-
        Date.parse(String(matricula.fecha_matricula||'').slice(0,10)+'T00:00:00Z'))/86400000)
      if(!Number.isFinite(antiguedad)||antiguedad<90)
        return NextResponse.json({status:'error',
          message:'La matrícula original debe tener al menos 90 días. Revise el proceso vigente.'},{status:409})
      const {data:controles,error:eControles}=await supabase.from('control_runt')
        .select('id,estado_certificacion,fecha_certificacion,observaciones,numero_proceso')
        .eq('matricula_id',id).order('numero_proceso',{ascending:false})
      if(eControles)throw eControles
      if(controles?.length!==1)return NextResponse.json({status:'error',
        message:'Se requiere una sola ficha RUNT histórica; revise individualmente los procesos múltiples.'},{status:409})
      const control=controles[0]
      if(String(control.estado_certificacion||'').toUpperCase()==='CERTIFICADO'||control.fecha_certificacion||
         esNoCursada(control)||esRepeticionAutorizada(control))
        return NextResponse.json({status:'error',
          message:'El curso está certificado o ya tiene una declaración administrativa registrada.'},{status:409})
      const {count,error:eUso}=await supabase.from('control_runt')
        .select('id',{head:true,count:'exact'}).eq('control_runt_anterior_id',control.id)
      if(eUso)throw eUso
      if(count)return NextResponse.json({status:'error',
        message:'Este proceso RUNT ya tiene una repetición vinculada.'},{status:409})
      const {data:otras,error:eOtras}=await supabase.from('aprendices')
        .select('id,categorias,fecha_matricula').eq('documento',matricula.documento)
      if(eOtras)throw eOtras
      if((otras||[]).some(otro=>Number(otro.id)!==id&&
         extraerCategoriasHistorial([otro]).includes(cats[0])&&
         (String(otro.fecha_matricula||'')>String(matricula.fecha_matricula||'')||
          (String(otro.fecha_matricula||'')===String(matricula.fecha_matricula||'')&&Number(otro.id)>id))))
        return NextResponse.json({status:'error',
          message:'Ya existe una matrícula posterior de esa categoría. Revise el expediente.'},{status:409})
      const anterior=control.observaciones
      const texto=MARCA_REPETICION+' FECHA: '+new Date().toISOString()+
        ' | RESPONSABLE: '+usuario+' | CATEGORIA: '+cats[0]+
        ' | RUNT EXTERNO REVISADO: SI | JUSTIFICACION: '+motivo
      const nuevas=[anterior,texto].filter(Boolean).join('\n')
      let q=supabase.from('control_runt').update({observaciones:nuevas})
        .eq('id',control.id).eq('estado_certificacion',control.estado_certificacion)
      q=anterior===null?q.is('observaciones',null):q.eq('observaciones',anterior)
      const {data:actualizada,error:eActualizar}=await q.select('id').maybeSingle()
      if(eActualizar)throw eActualizar
      if(!actualizada)return NextResponse.json({status:'error',
        message:'El control cambió durante la autorización. Vuelva a consultar.'},{status:409})
      return NextResponse.json({status:'success',
        message:'Repetición autorizada para una nueva matrícula '+cats[0]+'. Se conserva el expediente anterior.',
        data:{matricula_id:id,categoria:cats[0]}})
    }

    // =====================================================
    // DECLARAR INSCRIPCIÓN HISTÓRICA NO CURSADA
    // =====================================================
    if(accion==='declarar_matricula_historica_no_cursada'){
      const id=Number(body?.matricula_id)
      const motivo=normalizarTexto(body?.motivo)
      const responsable=normalizarTexto(body?.usuario)
      if(!Number.isSafeInteger(id)||id<=0||motivo.length<15||!responsable)
        return NextResponse.json({status:'error',
          message:'Seleccione la matrícula e indique responsable y justificación (mínimo 15 caracteres).'}, {status:400})
      const {data:matricula,error:errorMatricula}=await supabase.from('aprendices')
        .select('id,documento,consecutivo,fecha_matricula,categorias')
        .eq('id',id).maybeSingle()
      if(errorMatricula)throw errorMatricula
      if(!matricula)return NextResponse.json({status:'error',message:'Matrícula no encontrada.'},{status:404})
      // Se limita a inscripciones de años anteriores, nunca matrículas recientes.
      if(!matricula.fecha_matricula || String(matricula.fecha_matricula).slice(0,4)>=fechaBogotaInscripciones().slice(0,4))
        return NextResponse.json({status:'error',message:'Solo pueden revisarse matrículas de años anteriores.'},{status:409})
      const {data:controles,error:errorControles}=await supabase.from('control_runt')
        .select('id,matricula_id,numero_proceso,estado_registro,fecha_registro,estado_certificacion,fecha_certificacion,observaciones,created_at')
        .eq('matricula_id',id).order('numero_proceso',{ascending:false})
        .order('created_at',{ascending:false})
      if(errorControles)throw errorControles
      if(controles?.length!==1)return NextResponse.json({status:'error',
        message:'La matrícula tiene cero o múltiples procesos RUNT. Requiere revisión administrativa individual.'},{status:409})
      const control=controles[0]
      if(esNoCursada(control))return NextResponse.json({status:'error',
        message:'Esta matrícula ya fue declarada no cursada.'},{status:409})
      if(String(control.estado_registro||'').toUpperCase()!=='PENDIENTE'||
         String(control.estado_certificacion||'').toUpperCase()!=='PENDIENTE'||
         control.fecha_registro||control.fecha_certificacion)
        return NextResponse.json({status:'error',
          message:'Existe actividad o certificación RUNT; no procede la declaración.'},{status:409})
      for(const tabla of ['programacion_clases','control_sicov','control_siet']){
        const {count,error}=await supabase.from(tabla).select('id',{count:'exact',head:true})
          .eq('matricula_id',id)
        if(error)throw new Error('No fue posible verificar '+tabla+': '+error.message)
        if(count!==0)return NextResponse.json({status:'error',
          message:'La matrícula tiene registros en '+tabla+'. No puede declararse no cursada.'},{status:409})
      }
      const registro=MARCA_NO_CURSADA+' FECHA: '+new Date().toISOString()+
        ' | RESPONSABLE: '+responsable+' | MOTIVO: '+motivo
      const anterior=String(control.observaciones||'')
      const nuevas=[anterior,registro].filter(Boolean).join('\n')
      let consulta=supabase.from('control_runt').update({observaciones:nuevas})
        .eq('id',control.id).eq('estado_registro','PENDIENTE')
        .eq('estado_certificacion','PENDIENTE')
      consulta=anterior?consulta.eq('observaciones',anterior):consulta.is('observaciones',null)
      const {data:actualizado,error:errorGuardar}=await consulta.select('id').maybeSingle()
      if(errorGuardar)throw errorGuardar
      if(!actualizado)return NextResponse.json({status:'error',
        message:'El control cambió durante la revisión. Actualice el historial.'},{status:409})
      return NextResponse.json({status:'success',
        message:'Matrícula histórica declarada no cursada. Se conserva el historial y ahora puede revisarse una nueva inscripción.',
        data:{matricula_id:id,consecutivo:matricula.consecutivo}})
    }

    // =====================================================
    // CORRECCIÓN DE DATOS DEL EXPEDIENTE
    // Solo datos personales/contacto. Documento y categoría requieren
    // revisión de relaciones con RUNT, cuentas y programación.
    // Sin triggers ni funciones SQL; una actualización de aprendices.
    // =====================================================
    if (accion === 'corregir_datos_expediente') {
      const id=Number(body?.matricula_id)
      if(!Number.isSafeInteger(id)||id<=0)
        return NextResponse.json({status:'error',message:'Seleccione una matrícula válida.'},{status:400})
      const {data:origen,error:errorOrigen}=await supabase.from('aprendices')
        .select('*').eq('id',id).maybeSingle()
      if(errorOrigen)throw errorOrigen
      if(!origen)return NextResponse.json({status:'error',message:'Matrícula no encontrada.'},{status:404})
      if(normalizarTexto(body?.documento)!==normalizarTexto(origen.documento))
        return NextResponse.json({status:'error',message:'La corrección del número de documento requiere verificar las relaciones del expediente y sus pagos. No se cambió el documento.'},{status:409})
      const documentoNuevo=normalizarTexto(body?.documento_nuevo??origen.documento)
      const categoriaNueva=normalizarMayusculas(body?.categoria_nueva??origen.categorias?.[0])
      const cambioIdentidad=documentoNuevo!==origen.documento||
        categoriaNueva!==origen.categorias?.[0]
      // Correcciones administrativas: cualquier categoría oficial puede
      // reemplazar un error de digitación, aunque el CEA tenga otro nivel.
      // Nueva matrícula sigue validando el nivel sin cambios.
      if(!CATS_VALIDAS_GENERALES.has(categoriaNueva))
        return NextResponse.json({status:'error',
          message:'Seleccione una categoría válida del catálogo oficial.'},{status:400})
      if(!normalizarTexto(body.usuario))
        return NextResponse.json({status:'error',message:'No se identificó el usuario responsable.'},{status:400})
      const camposTextoMayusculas=['tipo_doc','lugar_expedicion','genero','nombres','apellidos',
        'direccion','barrio','ciudad','estado_civil','ocupacion','eps','nivel_educativo',
        'acudi_nombres','acudi_apellidos','acudi_tipo_doc','acudi_direccion','emergencia_nombre']
      const camposTexto=['celular','estrato','acudi_documento','acudi_celular','emergencia_celular']
      const camposCorreo=['correo','acudi_correo']
      const permitidos=[...camposTextoMayusculas,...camposTexto,...camposCorreo,'fecha_nacimiento']
      const recibidos=Object.keys(body?.datos||{})
      if(!recibidos.length||recibidos.some(k=>!permitidos.includes(k)))
        return NextResponse.json({status:'error',message:'La solicitud contiene campos no permitidos.'},{status:400})
      const cambios={}
      for(const k of recibidos){
        const v=body.datos[k]
        if(camposTextoMayusculas.includes(k))cambios[k]=normalizarMayusculas(v)
        else if(camposCorreo.includes(k))cambios[k]=normalizarCorreo(v)
        else if(k==='fecha_nacimiento')cambios[k]=normalizarTexto(v)
        else cambios[k]=normalizarTexto(v)
      }
      if('fecha_nacimiento' in cambios && (!fechaValida(cambios.fecha_nacimiento)||
        cambios.fecha_nacimiento>fechaBogotaInscripciones()))
        return NextResponse.json({status:'error',message:'Fecha de nacimiento inválida.'},{status:400})
      for(const campo of ['tipo_doc','nombres','apellidos']){
        if(campo in cambios&&!cambios[campo])
          return NextResponse.json({status:'error',message:'El campo '+campo+' es obligatorio.'},{status:400})
      }
      // Las mismas listas que utiliza Nueva matrícula. La API comprueba
      // nuevamente los datos; no confía en los selectores del navegador.
      const catalogos={
        tipo_doc:['CC','TI','CE','PA','PEP','PPT'],
        acudi_tipo_doc:['CC','TI','CE','PA','PEP','PPT'],
        genero:['MASCULINO','FEMENINO'],
        estado_civil:['SOLTERO/A','CASADO/A','UNIÓN LIBRE','VIUDO/A','DIVORCIADO/A'],
        ocupacion:['EMPLEADO','ESTUDIANTE','INDEPENDIENTE','COMERCIANTE','HOGAR','CONTRATISTA','EMPRESARIO','NO APLICA'],
        estrato:['1','2','3','4','5','6'],
        nivel_educativo:['BACHILLER','TÉCNICO','TECNÓLOGO','PROFESIONAL','ESPECIALISTA','MAESTRÍA','DOCTORADO','NO APLICA']
      }
      const despues={...origen,...cambios}
      const txt=k=>normalizarTexto(despues[k])
      for(const [campo,lista] of Object.entries(catalogos)){
        if(campo==='acudi_tipo_doc'&&!txt('acudi_documento')&&!txt('acudi_nombres'))continue
        if(!lista.includes(txt(campo).toUpperCase()))
          return NextResponse.json({status:'error',message:'Seleccione un valor válido para '+campo.replaceAll('_',' ')+'.'},{status:400})
      }
      for(const campo of ['nombres','apellidos','fecha_nacimiento','celular','direccion','barrio','ciudad','eps']){
        if(!txt(campo))
          return NextResponse.json({status:'error',message:'Complete el campo obligatorio '+campo.replaceAll('_',' ')+'.'},{status:400})
      }
      if(!/^\d{10}$/.test(txt('celular')))
        return NextResponse.json({status:'error',message:'Celular: debe contener 10 dígitos.'},{status:400})
      for(const campo of ['correo','acudi_correo']){
        if(txt(campo)&&!/^\S+@\S+\.\S+$/.test(txt(campo)))
          return NextResponse.json({status:'error',message:'Correo electrónico inválido.'},{status:400})
      }
      for(const campo of ['emergencia_celular','acudi_celular']){
        if(txt(campo)&&!/^\d{10}$/.test(txt(campo)))
          return NextResponse.json({status:'error',message:'El campo '+campo+' requiere 10 dígitos.'},{status:400})
      }
      const nacimiento=txt('fecha_nacimiento')
      const fecha=new Date(nacimiento+'T12:00:00Z')
      if(!fechaValida(nacimiento)||Number.isNaN(fecha.getTime())||
        fecha.toISOString().slice(0,10)!==nacimiento||nacimiento>fechaBogotaInscripciones())
        return NextResponse.json({status:'error',message:'Fecha de nacimiento no válida.'},{status:400})
      const hoyBogota=fechaBogotaInscripciones()
      const [anio,mes,dia]=hoyBogota.split('-').map(Number)
      let edad=anio-fecha.getUTCFullYear()
      if(mes<fecha.getUTCMonth()+1||(mes===fecha.getUTCMonth()+1&&dia<fecha.getUTCDate()))edad--
      if(edad<16)
        return NextResponse.json({status:'error',message:'El aprendiz debe tener al menos 16 años.'},{status:400})
      if(edad<18&&!['A2','B1'].includes(categoriaNueva))
        return NextResponse.json({status:'error',message:'Con 16 o 17 años solo se permite A2 o B1.'},{status:400})
      if(edad<18){
        for(const campo of ['acudi_nombres','acudi_apellidos','acudi_tipo_doc','acudi_documento','acudi_celular']){
          if(!txt(campo))return NextResponse.json({status:'error',message:'Complete los datos del acudiente.'},{status:400})
        }
        if(!/^\d+$/.test(txt('acudi_documento'))||!/^\d{10}$/.test(txt('acudi_celular')))
          return NextResponse.json({status:'error',message:'Revise documento y celular del acudiente.'},{status:400})
      }else if(!txt('emergencia_nombre')||!/^\d{10}$/.test(txt('emergencia_celular')))
        return NextResponse.json({status:'error',message:'Complete nombre y celular del contacto de emergencia.'},{status:400})
      // Un mismo documento puede tener varias matrículas históricas.
      // Una sola sentencia actualiza sus datos comunes sin cambiar IDs,
      // consecutivos, fecha de matrícula, categoría ni valores financieros.
      let relaciones=null
      if(cambioIdentidad){
        try{
          relaciones=await corregirIdentidadCategoria(supabase,{
            matriculaId:id,documentoAnterior:origen.documento,documentoNuevo,
            categoriaNueva,catalogo:[...CATS_VALIDAS_GENERALES]
          })
        }catch(e){
          return NextResponse.json({status:'error',message:e.message||
            'No se pudo corregir el documento o la categoría.'},{status:e.status||409})
        }
      }
      const {data:actualizados,error:errorActualizacion}=await supabase.from('aprendices')
        .update(cambios).eq('documento',documentoNuevo).select('id')
      if(errorActualizacion)throw errorActualizacion
      return NextResponse.json({status:'success',
        message:'Datos del expediente corregidos. Se conservaron los consecutivos y valores.',
        data:{matriculas_actualizadas:actualizados?.length||0,
          documento:documentoNuevo,categoria:categoriaNueva,relaciones}})
    }

    // =====================================================
    // REGISTRAR CONTINUACIÓN, SIN CREAR NUEVA MATRÍCULA
    // =====================================================
    if (accion === 'registrar_continuacion') {
      const matriculaId = Number(body?.matricula_id)
      const fecha = normalizarTexto(body?.fecha_continuacion)
      const motivo = normalizarTexto(body?.motivo)
      const observaciones = normalizarTexto(body?.observaciones) || null
      const responsable = normalizarTexto(body?.usuario)
      const valor = Number(body?.valor_continuacion)
      const esFecha = /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
        !Number.isNaN(Date.parse(fecha)) &&
        new Date(fecha + 'T12:00:00Z').toISOString().slice(0, 10) === fecha

      if (!Number.isSafeInteger(matriculaId) || matriculaId <= 0 ||
          !esFecha || motivo.length < 8 || !responsable ||
          body?.valor_continuacion === '' || body?.valor_continuacion == null ||
          !Number.isFinite(valor) || valor <= 0 ||
          Math.abs(valor - Math.round(valor * 100) / 100) > 1e-8) {
        return NextResponse.json({
          status: 'error',
          message: 'Indique una fecha válida, motivo, responsable y valor de continuación mayor que cero.',
        }, { status: 400 })
      }

      const { data: matricula, error: matriculaError } = await supabase
        .from('aprendices')
        .select('id,consecutivo,documento,categorias,fecha_matricula,origen_matricula,convenio_id')
        .eq('id', matriculaId)
        .maybeSingle()
      if (matriculaError) throw new Error('No fue posible consultar la matrícula: ' + matriculaError.message)
      if (!matricula) {
        return NextResponse.json({ status: 'error', message: 'Matrícula original no encontrada.' }, { status: 404 })
      }
      if (fecha < matricula.fecha_matricula || fecha > fechaBogotaInscripciones()) {
        return NextResponse.json({
          status: 'error',
          message: 'La fecha de continuación debe estar entre la matrícula original y hoy.',
        }, { status: 400 })
      }

      const controles = await obtenerControlesRuntExpediente(supabase, [matriculaId])
      const ultimoControl = construirMapaRuntActual(controles).get(String(matriculaId))
      const estadoActual = calcularEstadoOperativoRunt(ultimoControl)
      if (estadoActual.estado !== 'VENCIDO') {
        return NextResponse.json({
          status: 'error',
          message: 'La matrícula no tiene un proceso RUNT vencido y pendiente de certificación.',
        }, { status: 409 })
      }

      const { data: continuacionesPrevias, error: errorContinuaciones } = await supabase
        .from('matriculas_continuaciones')
        .select('id,created_at')
        .eq('matricula_id', matriculaId)
        .order('created_at', { ascending: false })
        .limit(1)
      if (errorContinuaciones) throw new Error('No fue posible validar las continuaciones: ' + errorContinuaciones.message)
      if (continuacionesPrevias?.[0] && Date.parse(continuacionesPrevias[0].created_at) >
          Date.parse(ultimoControl.created_at)) {
        return NextResponse.json({
          status: 'error',
          message: 'Esta continuación ya fue registrada. Continúe el proceso desde Control RUNT.',
        }, { status: 409 })
      }

      // Una continuación se asocia a la matrícula original y genera una
      // obligación propia; no crea controles SICOV/SIET ni matrícula adicional.
      const categoria = normalizarMayusculas(ultimoControl.categoria)
      const origenMatricula = normalizarMayusculas(matricula.origen_matricula) === 'CONVENIO'
        ? 'CONVENIO' : 'DIRECTO'

      const { data: continuacion, error: errorContinuacion } = await supabase
        .from('matriculas_continuaciones')
        .insert({
          matricula_id: matriculaId,
          fecha_continuacion: fecha,
          motivo,
          observaciones,
          registrado_por: responsable,
        })
        .select('id,matricula_id,fecha_continuacion,motivo,observaciones,registrado_por,created_at')
        .single()
      if (errorContinuacion) throw new Error('No fue posible guardar la continuación: ' + errorContinuacion.message)

      let obligacionCaja
      try {
        obligacionCaja = await crearObligacionInicialCaja({
          supabase,
          matriculas: [{
            id: matricula.id,
            documento: matricula.documento,
            categorias: [categoria],
            categoria,
          }],
          body: {
            usuario: responsable,
            valores_curso: [{ categoria, valor }],
            incluye_examen_medico: false,
            observaciones_financieras:
              `Continuación #${continuacion.id} de matrícula ${matricula.consecutivo}. Motivo: ${motivo}.` +
              (observaciones ? ` Observaciones: ${observaciones}` : ''),
          },
          origenMatricula,
          convenioSeleccionado: origenMatricula === 'CONVENIO'
            ? { id: matricula.convenio_id } : null,
          descripcionContinuacion:
            `CONTINUACIÓN MATRÍCULA ${matricula.consecutivo} · ${categoria} · RUNT PROCESO ${ultimoControl.numero_proceso || 1}`,
        })
      } catch (errorCaja) {
        // Compensación limitada al registro recién insertado; jamás borrar
        // matrícula, pagos ni obligaciones históricas.
        const { error: errorReversion } = await supabase
          .from('matriculas_continuaciones').delete().eq('id', continuacion.id)
        if (errorReversion) {
          console.error('CRÍTICO: continuación sin obligación, requiere revisión:', {
            continuacionId: continuacion.id, matriculaId, error: errorReversion.message,
          })
          return NextResponse.json({
            status: 'error',
            message: 'Se guardó la continuación, pero falló el cobro y no pudo revertirse. No repita la operación; solicite revisión administrativa.',
          }, { status: 500 })
        }
        return NextResponse.json({
          status: 'error',
          message: 'No fue posible crear la nueva obligación. No se registró la continuación. ' + errorCaja.message,
        }, { status: 500 })
      }

      return NextResponse.json({
        status: 'success',
        message: 'Continuación y nueva obligación registradas. Continúe con el pago y posteriormente con Control RUNT.',
        data: continuacion,
        consecutivo_original: matricula.consecutivo,
        obligacion: obligacionCaja,
      }, { status: 201 })
    }

    // =====================================================
    // CREAR CONVENIO
    // =====================================================

    if (
      accion ===
      'crear_convenio'
    ) {
      try {
        const convenio =
          await crearConvenioRapido(
            supabase,
            body
          )

        return NextResponse.json(
          {
            status:
              'success',

            message:
              'Convenio creado correctamente.',

            data:
              convenio,

            empresa:
              construirEmpresaRespuesta(
                empresa
              ),
          },
          {
            status:
              201,
          }
        )
      } catch (
        errorConvenio
      ) {
        return NextResponse.json(
          {
            status:
              'error',

            message:
              errorConvenio
                ?.message ||
              'No fue posible crear el convenio.',

            data:
              errorConvenio
                ?.data ||
              null,
          },
          {
            status:
              Number(
                errorConvenio
                  ?.status
              ) ||
              400,
          }
        )
      }
    }

    // =====================================================
    // OBLIGATORIOS
    // =====================================================

    const faltantes =
      validarObligatorios(
        body
      )

    if (
      faltantes.length >
      0
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            `Campos obligatorios faltantes: ${faltantes.join(', ')}`,
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // DOCUMENTO
    // =====================================================

    const documento =
      normalizarTexto(
        body.documento
      )

    if (
      !/^\d+$/.test(
        documento
      )
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            'El documento debe contener únicamente dígitos.',
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // CATEGORÍAS SOLICITADAS
    // =====================================================

    const categorias =
      limpiarCategorias(
        body.categorias
      )

    if (
      categorias.length ===
      0
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            'Debe seleccionar al menos una categoría.',
        },
        {
          status:
            400,
        }
      )
    }

    if (
      categorias.length >
      2
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            'Solo se permiten máximo dos categorías por proceso de matrícula.',
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // VALIDACIÓN REAL CONTRA NIVEL DEL CEA
    // =====================================================

    const validacionNivel =
      validarCategoriasPorNivel(
        categorias,
        empresa
      )

    if (
      !validacionNivel.ok
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            validacionNivel.message,

          nivel_cea:
            empresa?.nivel_cea ||
            '',

          categorias_habilitadas:
            obtenerCategoriasHabilitadasEmpresa(
              empresa
            ),
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // ORIGEN
    // =====================================================

    const origenMatricula =
      normalizarOrigenMatricula(
        body?.origen_matricula
      )

    if (
      !origenMatricula
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            'El origen de matrícula no es válido. Use DIRECTO o CONVENIO.',
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // INFORMACIÓN FINANCIERA
    // =====================================================

    // El valor inicial de nuevas matrículas siempre se establece desde Caja.
    const datosPendientes = {
      ...body,
      valores_curso: categorias.map(categoria => ({ categoria, valor: 0 })),
      incluye_examen_medico: false,
      valor_examen_medico: 0,
      observaciones_financieras: '',
    }
    const validacionFinanciera = validarInformacionFinanciera(
      datosPendientes, categorias, true
    )

    if (
      !validacionFinanciera.ok
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            validacionFinanciera.message,
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // CONSULTA RUNT: RESPONSABILIDAD DEL MÓDULO CONTROL RUNT
    // =====================================================
    // La inscripción no requiere consulta ciudadana previa. crearControlesRunt()
    // genera los controles con verificación PENDIENTE, resultado null,
    // sin fecha ni usuario de verificación. La API de Control RUNT es la
    // única responsable de registrar la consulta posteriormente.

    // =====================================================
    // CONVENIO
    // =====================================================

    let convenioSeleccionado

    try {
      convenioSeleccionado =
        await resolverConvenioSeleccionado(
          supabase,
          body,
          origenMatricula
        )
    } catch (
      errorConvenio
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            errorConvenio
              ?.message ||
            'No fue posible validar el convenio.',
        },
        {
          status:
            400,
        }
      )
    }

    // =====================================================
    // HISTORIAL
    // =====================================================

    const historial =
      await obtenerHistorial(
        supabase,
        documento
      )

    // A2 independiente: un curso de automóvil pendiente no impide
    // matricularse por primera vez en A2. Un A2 pendiente tampoco
    // bloquea una categoría de automóvil admisible por progresión.
    const habilitacion=await historialHabilitadoMatricula(supabase,historial)
    const repeticionId=Number(body?.repeticion_matricula_origen_id)
    const repeticion=habilitacion.repetibles.get(repeticionId)
    // Sin seleccionar explícitamente la matrícula de origen no se excluye
    // ninguna matrícula autorizada de las reglas ni del historial.
    const historialParaReglas=repeticionId
      ? historial.filter(r=>!habilitacion.excluidas.has(Number(r.id))&&Number(r.id)!==repeticionId)
      : historial.filter(r=>!habilitacion.excluidas.has(Number(r.id)))
    if(repeticionId && (!repeticion || categorias.length!==1 ||
        categorias[0]!==repeticion.categoria))
      return NextResponse.json({status:'error',
        message:'La autorización de repetición no está vigente o no corresponde a la categoría solicitada.'},{status:409})
    const restriccionNuevaMatricula = await verificarCertificacionHistorial(supabase, historialParaReglas)
    const bloqueadas = categoriasBloqueadasPorPendientes(
      restriccionNuevaMatricula.pendientes,
      extraerCategoriasHistorial(historialParaReglas)
    )
    if (categorias.some(categoria => bloqueadas.includes(categoria))) {
      return NextResponse.json({
        status: 'error',
        code: 'MATRICULA_AUTOMOVIL_ANTERIOR_SIN_CERTIFICAR',
        message: 'Existe una matrícula de automóvil sin certificación RUNT confirmada. Solo se permite una primera matrícula A2 independiente. Para cambiar el curso consulte el expediente.',
        pendientes: restriccionNuevaMatricula.pendientes,
      }, { status: 409 })
    }

    // =====================================================
    // CATEGORÍAS YA EXISTENTES
    // =====================================================

    const categoriasExistentes =
      new Set()

    for (
      const registro of
        historialParaReglas
    ) {
      const existentes =
        limpiarCategorias(
          registro
            ?.categorias
        )

      for (
        const categoria of
          existentes
      ) {
        categoriasExistentes.add(
          categoria
        )
      }
    }

    // Validación de progresión compartida con Nueva Matrícula.
    // No se infiere licencia expedida de la existencia de una matrícula.
    const historialCategorias = extraerCategoriasHistorial(historialParaReglas)
    const fechaNacimiento = normalizarTexto(body?.fecha_nacimiento)
    let edadMatricula = null
    if (/^\d{4}-\d{2}-\d{2}$/.test(fechaNacimiento)) {
      const nacimiento = new Date(fechaNacimiento + 'T12:00:00Z')
      const hoy = new Date()
      if (!Number.isNaN(nacimiento.getTime())) {
        edadMatricula = hoy.getUTCFullYear() - nacimiento.getUTCFullYear()
        const aniversarioPendiente =
          hoy.getUTCMonth() < nacimiento.getUTCMonth() ||
          (hoy.getUTCMonth() === nacimiento.getUTCMonth() && hoy.getUTCDate() < nacimiento.getUTCDate())
        if (aniversarioPendiente) edadMatricula -= 1
      }
    }
    const progresion = validarSeleccionCategorias({
      seleccion: categorias,
      historial: historialCategorias,
      habilitadas: obtenerCategoriasHabilitadasEmpresa(empresa),
      edad: edadMatricula,
    })
    if (!progresion.ok) {
      return NextResponse.json({
        status: 'error',
        message: progresion.message,
      }, { status: 409 })
    }

    const repetidas =
      categorias.filter(
        categoria =>
          categoriasExistentes.has(
            categoria
          )
      )

    if (
      repetidas.length >
      0
    ) {
      return NextResponse.json(
        {
          status:
            'error',

          message:
            repetidas.length ===
            1
              ? `El aprendiz ya tiene registrada la categoría ${repetidas[0]}.`
              : `El aprendiz ya tiene registradas las categorías ${repetidas.join(', ')}.`,
        },
        {
          status:
            409,
        }
      )
    }

    // =====================================================
    // PAYLOAD
    // =====================================================

    const payloadBase =
      construirPayloadBase(
        body,
        {
          origenMatricula,

          convenioSeleccionado,
        }
      )

    const registros =
      categorias.map(
        categoria => ({
          ...payloadBase,

          categorias: [
            categoria,
          ],
        })
      )

    // =====================================================
    // CREAR MATRÍCULAS
    // =====================================================

    const {
      data:
        dataMatriculas,

      error:
        errorMatriculas,
    } =
      await supabase
        .from(
          'aprendices'
        )
        .insert(
          registros
        )
        .select(`
          id,
          consecutivo,
          fecha_matricula,
          documento,
          nombres,
          apellidos,
          categorias,
          estado,
          origen_matricula,
          convenio_id,
          convenio
        `)

    if (
      errorMatriculas
    ) {
      console.error(
        'Error insertando matrícula(s):',
        errorMatriculas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            `No fue posible crear la matrícula: ${errorMatriculas.message}`,
        },
        {
          status:
            400,
        }
      )
    }

    matriculasCreadas =
      Array.isArray(
        dataMatriculas
      )
        ? dataMatriculas
        : []

    if (
      matriculasCreadas.length !==
      registros.length
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se crearon correctamente todas las matrículas solicitadas.',
        },
        {
          status:
            500,
        }
      )
    }

    // =====================================================
    // RUNT
    // =====================================================

    let controlesRunt =
      []

    try {
      controlesRunt =
        await crearControlesRunt(
          supabase,
          matriculasCreadas,
          repeticion ? {...body,_repeticion_control_anterior_id:repeticion.control_id,
            _repeticion_matricula_anterior_id:repeticionId} : body
        )
    } catch (
      errorRunt
    ) {
      console.error(
        'Error creando controles RUNT:',
        errorRunt
      )

      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            `La matrícula no pudo completarse porque falló la creación del Control RUNT: ${errorRunt.message}`,
        },
        {
          status:
            500,
        }
      )
    }

    if (
      controlesRunt.length !==
      matriculasCreadas.length
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se pudieron crear correctamente todos los controles RUNT.',
        },
        {
          status:
            500,
        }
      )
    }

    // =====================================================
    // SICOV
    // =====================================================

    let controlesSicov =
      []

    try {
      controlesSicov =
        await crearControlesSicov(
          supabase,
          matriculasCreadas
        )
    } catch (
      errorSicov
    ) {
      console.error(
        'Error creando controles SICOV:',
        errorSicov
      )

      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            `La matrícula no pudo completarse porque falló la creación del Control SICOV: ${errorSicov.message}`,
        },
        {
          status:
            500,
        }
      )
    }

    if (
      controlesSicov.length !==
      matriculasCreadas.length
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se pudieron crear correctamente todos los controles SICOV.',
        },
        {
          status:
            500,
        }
      )
    }

    // =====================================================
    // SIET
    // =====================================================

    let controlesSiet =
      []

    try {
      controlesSiet =
        await crearControlesSiet(
          supabase,
          matriculasCreadas
        )
    } catch (
      errorSiet
    ) {
      console.error(
        'Error creando controles SIET:',
        errorSiet
      )

      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            `La matrícula no pudo completarse porque falló la creación del Control SIET: ${errorSiet.message}`,
        },
        {
          status:
            500,
        }
      )
    }

    if (
      controlesSiet.length !==
      matriculasCreadas.length
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se pudieron crear correctamente todos los controles SIET.',
        },
        {
          status:
            500,
        }
      )
    }

    // =====================================================
    // OBLIGACIÓN ÚNICA DE CAJA
    // =====================================================

    let obligacionCaja =
      null

    try {
      obligacionCaja =
        await crearObligacionInicialCaja({
          supabase,

          matriculas:
            matriculasCreadas,

          body: datosPendientes,
          permitirPendiente: true,

          origenMatricula,

          convenioSeleccionado,
        })
    } catch (
      errorCaja
    ) {
      console.error(
        'Error creando obligación de Caja:',
        errorCaja
      )

      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            `La matrícula no pudo completarse porque falló la creación de la obligación de Caja: ${errorCaja.message}`,
        },
        {
          status:
            500,
        }
      )
    }

    if (
      !obligacionCaja
        ?.cuenta
        ?.id
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se creó correctamente la obligación financiera.',
        },
        {
          status:
            500,
        }
      )
    }

    const cantidadDetallesEsperados =
      matriculasCreadas.length +
      (
        validacionFinanciera
          .incluyeExamenMedico
          ? 1
          : 0
      )

    if (
      obligacionCaja
        .detalles
        .length !==
      cantidadDetallesEsperados
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )

      return NextResponse.json(
        {
          status:
            'error',

          message:
            'No se crearon correctamente todos los componentes de la obligación financiera.',
        },
        {
          status:
            500,
        }
      )
    }

    // =====================================================
    // CONSECUTIVOS
    // =====================================================

    const consecutivos =
      matriculasCreadas
        .map(
          matricula =>
            matricula
              ?.consecutivo
        )
        .filter(
          valor =>
            valor !==
              null &&
            valor !==
              undefined
        )

    // =====================================================
    // RESPUESTA
    // =====================================================

    return NextResponse.json(
      {
        status:
          'success',

        message:
          matriculasCreadas.length >
          1
            ? `${matriculasCreadas.length} matrículas creadas correctamente.`
            : 'Matrícula creada correctamente.',

        data: {
          matriculas:
            matriculasCreadas,

          consecutivos,

          total:
            matriculasCreadas.length,

          controles_runt:
            controlesRunt,

          controles_sicov:
            controlesSicov,

          controles_siet:
            controlesSiet,

          cuenta_aprendiz:
            obligacionCaja
              .cuenta,

          cuenta_aprendiz_detalle:
            obligacionCaja
              .detalles,

          cuentas_aprendiz: [
            obligacionCaja
              .cuenta,
          ],

          origen_matricula:
            origenMatricula,

          convenio:
            convenioSeleccionado,

          nivel_cea:
            empresa?.nivel_cea ||
            '',

          categorias_habilitadas:
            obtenerCategoriasHabilitadasEmpresa(
              empresa
            ),
        },

        empresa:
          construirEmpresaRespuesta(
            empresa
          ),
      },
      {
        status:
          201,
      }
    )
  } catch (
    error
  ) {
    console.error(
      'Error POST /api/admin/inscripciones/aprendices:',
      error
    )

    if (
      supabase &&
      matriculasCreadas.length >
        0
    ) {
      await rollbackProcesoMatricula(
        supabase,
        matriculasCreadas
      )
    }

    return respuestaError(
      error
    )
  }
}