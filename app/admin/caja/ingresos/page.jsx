// app/admin/caja/ingresos/page.jsx

'use client'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  useRouter,
} from 'next/navigation'

import { HandCoins, RefreshCw } from 'lucide-react'

import EncabezadoModulo from '@/components/admin/EncabezadoModulo'
import { ENTIDADES_FINANCIERAS_CAJA } from '@/lib/catalogoEntidadesFinancierasCaja'
import {
  BotonActualizar,
  BotonAgregar,
  BotonVerDetalle,
  BotonGuardar,
  BotonCancelar,
  BotonImprimir,
  ESTILO_CONTENEDORES,
  ESTILO_ENCABEZADO_TABLA,
  ESTILO_SECCIONES,
  ESTILO_SECCIONES_SECUNDARIAS,
  ESTILO_TARJETAS,
  MarcoTabla,
} from '@/components/admin/EstiloModulo'

import OtrosIngresosDrawer
  from './components/OtrosIngresosDrawer'
import IngresosDia from './IngresosDia'

import {
  imprimirReciboOtrosIngresos,
} from './components/imprimirReciboOtrosIngresos'

// =========================================================
// CONSTANTES
// =========================================================

const API_URL =
  '/api/admin/caja'

// El ID es técnico; el número impreso procede exclusivamente del histórico.
function numeroReciboCaja(recibo) {
  const referencia = String(recibo?.referencia_pago ?? '').trim()
  return /^[0-9]+$/.test(referencia) ? referencia : '-'
}

const CATEGORIAS = [
  '',
  'A2',
  'B1',
  'B2',
  'C1',
  'RC1',
  'C2',
  'C3',
]

const ESTADOS = [
  '',
  'PENDIENTE',
  'ABONADO',
  'PAZ_Y_SALVO',
]

const ORIGENES_PAGO = [
  'DIRECTO',
  'CONVENIO',  
  'OTRO',
]

// =========================================================
// HELPERS
// =========================================================

function texto(
  valor
) {
  return String(
    valor ?? ''
  ).trim()
}

function mayusculas(
  valor
) {
  return texto(
    valor
  ).toUpperCase()
}

function normalizarComparacion(
  valor
) {
  return mayusculas(
    valor
  )
    .normalize(
      'NFD'
    )
    .replace(
      /[\u0300-\u036f]/g,
      ''
    )
    .replace(
      /\s+/g,
      ' '
    )
    .trim()
}

function obtenerNitUsuario(
  user
) {
  return texto(
    user?.nit ||
    user?.nitEmpresa ||
    user?.nit_empresa ||
    user?.empresaNit ||
    user?.empresa_nit ||
    ''
  )
}

function obtenerNombreUsuario(
  user
) {
  return (
    user?.nombreCompleto ||
    user?.nombre_completo ||
    user?.usuario ||
    user?.nombre ||
    user?.correo ||
    user?.email ||
    ''
  )
}

function obtenerNombreEmpresa(
  user
) {
  return (
    user?.nombreEmpresa ||
    user?.nombre_empresa ||
    user?.empresa ||
    ''
  )
}

function ayerColombiaCaja() {
  const fecha=new Date(hoyColombia()+'T12:00:00Z')
  fecha.setUTCDate(fecha.getUTCDate()-1)
  return fecha.toISOString().slice(0,10)
}

function hoyColombia() {
  return new Intl.DateTimeFormat(
    'en-CA',
    {
      timeZone:
        'America/Bogota',

      year:
        'numeric',

      month:
        '2-digit',

      day:
        '2-digit',
    }
  ).format(
    new Date()
  )
}

function formatearMoneda(
  valor
) {
  return new Intl.NumberFormat(
    'es-CO',
    {
      style:
        'currency',

      currency:
        'COP',

      minimumFractionDigits:
        0,

      maximumFractionDigits:
        0,
    }
  ).format(
    Number(
      valor ||
      0
    )
  )
}

function visualizarPesosCampo(valor) {
  const digitos = String(valor ?? '').replace(/\D/g, '')
  return digitos ? '$ ' + digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''
}
function leerPesosCampo(valor) {
  return String(valor ?? '').replace(/\D/g, '')
}

function nombreCompletoCuenta(
  cuenta
) {
  return (
    cuenta
      ?.aprendiz
      ?.nombre_completo ||
    cuenta?.nombre_aprendiz_consulta ||
    [
      cuenta
        ?.aprendiz
        ?.nombres,

      cuenta
        ?.aprendiz
        ?.apellidos,
    ]
      .filter(
        Boolean
      )
      .join(
        ' '
      )
      .trim() ||
    '-'
  )
}

function obtenerCategoriasCuenta(
  cuenta
) {
  const categoriasDirectas =
    Array.isArray(
      cuenta?.categorias
    )
      ? cuenta.categorias
      : []

  const categoriasDetalles =
    Array.isArray(
      cuenta?.detalles
    )
      ? cuenta.detalles.flatMap(
          detalle =>
            Array.isArray(
              detalle?.categorias
            )
              ? detalle.categorias
              : []
        )
      : []

  return [
    ...new Set(
      [
        ...categoriasDirectas,
        ...categoriasDetalles,
      ]
        .map(
          item =>
            mayusculas(
              item
            )
        )
        .filter(
          Boolean
        )
    ),
  ]
}

function textoCategoriasCuenta(
  cuenta
) {
  const categorias =
    obtenerCategoriasCuenta(
      cuenta
    )

  return categorias.length
    ? categorias.join(' / ')
    : '-'
}

function formatearFecha(
  fecha
) {
  if (
    !fecha
  ) {
    return '-'
  }

  try {
    return new Intl.DateTimeFormat(
      'es-CO',
      {
        year:
          'numeric',

        month:
          '2-digit',

        day:
          '2-digit',

        timeZone:
          'America/Bogota',
      }
    ).format(
      new Date(
        `${fecha}T12:00:00`
      )
    )
  } catch {
    return fecha
  }
}

function fechaMatriculaCuenta(
  cuenta
) {
  return (
    cuenta?.aprendiz?.fecha_matricula ||
    cuenta?.matriculas?.[0]?.fecha_matricula ||
    ''
  )
}

function esCuentaConvenio(
  cuenta
) {
  return (
    mayusculas(
      cuenta?.origen_matricula ||
      cuenta?.aprendiz?.origen_matricula ||
      cuenta?.origen_pago
    ) === 'CONVENIO'
  )
}

function origenCuentaVisible(
  cuenta,
  empresaNombre
) {
  if (
    esCuentaConvenio(
      cuenta
    )
  ) {
    return (
      cuenta?.convenio?.nombre ||
      cuenta?.aprendiz?.convenio ||
      'CONVENIO'
    )
  }

  return (
    empresaNombre ||
    'DIRECTO'
  )
}

function cuentaTieneConcepto(
  cuenta,
  conceptoId
) {
  if (
    !conceptoId
  ) {
    return true
  }

  return (
    Array.isArray(
      cuenta?.detalles
    ) &&
    cuenta.detalles.some(
      detalle =>
        String(
          detalle?.concepto_id
        ) ===
        String(
          conceptoId
        )
    )
  )
}

function obtenerConceptosCuenta(
  cuenta
) {
  const nombres =
    Array.isArray(
      cuenta?.detalles
    )
      ? cuenta.detalles
          .map(
            detalle =>
              mayusculas(
                detalle?.concepto?.nombre
              )
          )
          .filter(
            Boolean
          )
      : []

  return [
    ...new Set(
      nombres
    ),
  ]
}

function conceptoPrincipalCuenta(
  cuenta
) {
  const conceptos =
    obtenerConceptosCuenta(
      cuenta
    )

  if (
    conceptos.includes(
      'CURSO'
    )
  ) {
    return 'CURSO'
  }

  if (
    conceptos.length >
    0
  ) {
    return conceptos[0]
  }

  return (
    cuenta?.descripcion ||
    '-'
  )
}

function nombreMedioPagoVisible(
  nombre
) {
  const valor =
    mayusculas(
      nombre
    )

  if (
    [
      'TARJETA CREDITO',
      'TARJETA CRÉDITO',
      'TARJETA DE CREDITO',
      'TARJETA DE CRÉDITO',
      'CREDITO',
      'CRÉDITO',
    ].includes(
      valor
    )
  ) {
    return 'CREDITO'
  }

  if (
    [
      'TARJETA DEBITO',
      'TARJETA DÉBITO',
      'TARJETA DE DEBITO',
      'TARJETA DE DÉBITO',
      'DEBITO',
      'DÉBITO',
    ].includes(
      valor
    )
  ) {
    return 'DEBITO'
  }

  if (
    [
      'EFECTIVO',
      'NEQUI',
      'DAVIPLATA',
      'PSE',
      'TRANSFERENCIA',
      'OTRO',
    ].includes(
      valor
    )
  ) {
    return valor
  }

  return ''
}

function nombreCompletoMatricula(
  matricula
) {
  return (
    matricula
      ?.nombre_completo ||
    [
      matricula?.nombres,
      matricula?.apellidos,
    ]
      .filter(
        Boolean
      )
      .join(
        ' '
      )
      .trim() ||
    '-'
  )
}

function escaparHtml(
  valor
) {
  return String(
    valor ?? ''
  )
    .replaceAll(
      '&',
      '&amp;'
    )
    .replaceAll(
      '<',
      '&lt;'
    )
    .replaceAll(
      '>',
      '&gt;'
    )
    .replaceAll(
      '"',
      '&quot;'
    )
    .replaceAll(
      "'",
      '&#039;'
    )
}

// =========================================================
// FETCH SEGURO
// =========================================================

async function fetchJsonSeguro(
  url,
  options = {}
) {
  const response =
    await fetch(
      url,
      {
        cache:
          'no-store',

        ...options,
      }
    )

  const textoRespuesta =
    await response.text()

  let data

  try {
    data =
      textoRespuesta
        ? JSON.parse(
            textoRespuesta
          )
        : {}
  } catch {
    console.error(
      `API NO JSON | URL: ${url} | HTTP: ${response.status} | RESPUESTA: ${textoRespuesta.slice(
        0,
        1000
      )}`
    )

    throw new Error(
      'El servidor devolvió una respuesta no válida.'
    )
  }

  if (
    !response.ok ||
    data?.status ===
      'error'
  ) {
    throw new Error(
      data?.message ||
      data?.error ||
      `Error HTTP ${response.status}`
    )
  }

  return data
}

// =========================================================
// BADGE ESTADO
// =========================================================

function BadgeEstado({
  estado,
}) {
  const valor =
    mayusculas(
      estado
    )

  let clases =
    'bg-gray-100 text-gray-600 border-gray-200'

  if (
    valor ===
    'PENDIENTE'
  ) {
    clases =
      'bg-amber-50 text-amber-700 border-amber-200'
  }

  if (
    valor ===
    'ABONADO'
  ) {
    clases =
      'bg-blue-50 text-blue-700 border-blue-200'
  }

  if (
    valor ===
    'PAZ_Y_SALVO'
  ) {
    clases =
      'bg-emerald-50 text-emerald-700 border-emerald-200'
  }

  return (
    <span
      className={`
        inline-flex
        items-center
        rounded-full
        border
        px-2.5
        py-1
        text-[10px]
        font-bold
        ${clases}
      `}
    >
      {valor ===
      'PAZ_Y_SALVO'
        ? 'PAZ Y SALVO'
        : valor}
    </span>
  )
}

// =========================================================
// TARJETA RESUMEN
// =========================================================

function TarjetaResumen({
  titulo,
  valor,
  subtitulo,
  icono,
}) {
  return (
    <div
      className="flex min-h-[82px] items-center justify-between gap-3 px-3 py-2.5"
      style={{
        backgroundColor: ESTILO_TARJETAS.fondo,
        border: `1px solid #B8C6D1`,
        borderRadius: `${ESTILO_TARJETAS.radio}px`,
        boxShadow: '0 2px 7px rgba(15, 23, 42, 0.09)',
      }}
    >
      <div className="min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-wide text-gray-500">
          {titulo}
        </p>
        <p className="mt-0.5 text-lg font-black text-gray-900">
          {valor}
        </p>
        {subtitulo && (
          <p className="mt-0.5 text-[9px] text-gray-500">
            {subtitulo}
          </p>
        )}
      </div>

      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
        <i className={icono}></i>
      </div>
    </div>
  )
}

// =========================================================
// PAGE
// =========================================================

export default function CajaIngresosPage() {
  const router =
    useRouter()

  // =======================================================
  // SESIÓN
  // =======================================================

  const [
    user,
    setUser,
  ] =
    useState(
      null
    )

  const [
    nit,
    setNit,
  ] =
    useState('')

  const [
    empresaNombre,
    setEmpresaNombre,
  ] =
    useState('')

  const [
    empresaDatos,
    setEmpresaDatos,
  ] =
    useState({
      direccion: '',
      telefono: '',
      email_principal: '',
    })

  const [
    sesionLista,
    setSesionLista,
  ] =
    useState(
      false
    )

  // =======================================================
  // DATOS
  // =======================================================

  const [
    conceptos,
    setConceptos,
  ] =
    useState([])

  const [
    mediosPago,
    setMediosPago,
  ] =
    useState([])

  const [
    convenios,
    setConvenios,
  ] =
    useState([])

  const [
    cuentas,
    setCuentas,
  ] =
    useState([])

  const [
  ingresosLibres,
  setIngresosLibres,
] =
  useState([])

const [
  cargandoIngresosLibres,
  setCargandoIngresosLibres,
] =
  useState(
    false
  )

  const [
    resumenDia,
    setResumenDia,
  ] =
    useState({
      total_ingresos:
        0,

      cantidad_recibos:
        0,
    })

  // =======================================================
  // FILTROS
  // =======================================================

  const [
  tipoConsulta,
  setTipoConsulta,
] =
  useState(
    'OBLIGACIONES'
  )
  const [
    busqueda,
    setBusqueda,
  ] =
    useState('')

  const [
    estado,
    setEstado,
  ] =
    useState('')

  const [paginaCuentas, setPaginaCuentas] = useState(1)
  const [porPaginaCuentas, setPorPaginaCuentas] = useState(25)
  const [totalCuentas, setTotalCuentas] = useState(0)
  const [hayMasCuentas, setHayMasCuentas] = useState(false)

  const [
    categoria,
    setCategoria,
  ] =
    useState('')

  const [
    conceptoFiltro,
    setConceptoFiltro,
  ] =
    useState('')

  // =======================================================
  // BÚSQUEDA MATRÍCULA
  // =======================================================

  const [
    buscarMatricula,
    setBuscarMatricula,
  ] =
    useState('')

  const [
    matriculasEncontradas,
    setMatriculasEncontradas,
  ] =
    useState([])

  const [
    buscandoMatricula,
    setBuscandoMatricula,
  ] =
    useState(
      false
    )

  // =======================================================
  // DRAWER NUEVA OBLIGACIÓN
  // =======================================================

  const [
    drawerConcepto,
    setDrawerConcepto,
  ] =
    useState(
      false
    )

  const [
    matriculaConcepto,
    setMatriculaConcepto,
  ] =
    useState(
      null
    )

  const [
    formConcepto,
    setFormConcepto,
  ] =
    useState({
      concepto_id:
        '',

      valor_total:
        '',

      origen_pago:
        'DIRECTO',

      convenio_id:
        '',

      descripcion:
        '',

      observaciones:
        '',
    })

  // =======================================================
  // DRAWER REGISTRAR PAGO
  // =======================================================

  const [
    drawerPago,
    setDrawerPago,
  ] =
    useState(false)

  const [
    cuentaPago,
    setCuentaPago,
  ] =
    useState(null)

  const [
    formPago,
    setFormPago,
  ] =
    useState({
      medio_pago_id: '',
      valor: '',
      pagado_por: 'APRENDIZ',
      nombre_pagador: '',
      documento_pagador: '',
      entidad_financiera: '',
      fecha: '',
      motivo_registro_anterior: '',
      observaciones: '',
    })

    const [
    drawerOtrosIngresos,
    setDrawerOtrosIngresos,
  ] = useState(false)

  // =======================================================
  // DRAWER DETALLE FINANCIERO
  // =======================================================

  const [
    drawerDetalle,
    setDrawerDetalle,
  ] =
    useState(false)

  const [
    detalleFinanciero,
    setDetalleFinanciero,
  ] =
    useState(null)

  const [
    cargandoDetalle,
    setCargandoDetalle,
  ] =
    useState(false)

  const [vistaIngresos, setVistaIngresos] = useState('OBLIGACIONES')
  const [fechaOtrosDesde, setFechaOtrosDesde] = useState('')
  const [fechaOtrosHasta, setFechaOtrosHasta] = useState('')
  const [resumenOtros,setResumenOtros]=useState({total:0,cantidad:0})
  const [modalCorregirObligacion,setModalCorregirObligacion]=useState(false)
  const [valoresCorregirObligacion,setValoresCorregirObligacion]=useState({})
  const [errorCorregirObligacion,setErrorCorregirObligacion]=useState('')
  const [modalCorreccionConjunta,setModalCorreccionConjunta]=useState(false)
  const [reciboCorreccionConjunta,setReciboCorreccionConjunta]=useState(null)
  const [valoresCorreccionConjunta,setValoresCorreccionConjunta]=useState({})
  const [motivoCorreccionConjunta,setMotivoCorreccionConjunta]=useState('')
  const [confirmacionCorreccionConjunta,setConfirmacionCorreccionConjunta]=useState(false)
  const [errorCorreccionConjunta,setErrorCorreccionConjunta]=useState('')
  const [reciboHistoricoEditando, setReciboHistoricoEditando] = useState(null)
  const [reciboParaAnular, setReciboParaAnular] = useState(null)
  const [motivoAnulacionRecibo, setMotivoAnulacionRecibo] = useState('')
  const [errorAnulacionRecibo, setErrorAnulacionRecibo] = useState('')
  const [errorCorreccionRecibo, setErrorCorreccionRecibo] = useState('')
  const [correccionHistorica, setCorreccionHistorica] = useState({
    fecha: '', medio_pago_id: '', referencia_pago: '', valor:'', motivo: ''
  })
  // Modal independiente para obligaciones creadas sin valor de curso.
  const [modalLiquidacion, setModalLiquidacion] = useState(null)
  const [valoresLiquidacion, setValoresLiquidacion] = useState({})
  const [incluirExamenLiquidacion, setIncluirExamenLiquidacion] = useState(false)
  const [valorExamenLiquidacion, setValorExamenLiquidacion] = useState('')
  const [motivoLiquidacion, setMotivoLiquidacion] = useState('')
  const [cargandoLiquidacion, setCargandoLiquidacion] = useState(false)

  // =======================================================
  // UI
  // =======================================================

  const [
    cargando,
    setCargando,
  ] =
    useState(
      false
    )

  const [
    procesando,
    setProcesando,
  ] =
    useState(
      false
    )

  const [
    error,
    setError,
  ] =
    useState('')

  const [
    mensaje,
    setMensaje,
  ] =
    useState('')

  // =======================================================
  // SESIÓN
  // =======================================================

  useEffect(
    () => {
      try {
        const stored =
          localStorage.getItem(
            'currentUser'
          )

        if (
          !stored
        ) {
          router.push(
            '/login'
          )

          return
        }

        const usuario =
          JSON.parse(
            stored
          )

        const nitUsuario =
          obtenerNitUsuario(
            usuario
          )

        if (
          !nitUsuario
        ) {
          setError(
            'No se encontró el NIT del CEA.'
          )

          setSesionLista(
            true
          )

          return
        }

        setUser(
          usuario
        )

        setNit(
          nitUsuario
        )

        setEmpresaNombre(
          obtenerNombreEmpresa(
            usuario
          )
        )

        setSesionLista(
          true
        )
      } catch (
        errorSesion
      ) {
        console.error(
          'Error leyendo sesión:',
          errorSesion
        )

        router.push(
          '/login'
        )
      }
    },
    [
      router,
    ]
  )

  const usuarioOperacion =
    useMemo(
      () =>
        obtenerNombreUsuario(
          user
        ),
      [
        user,
      ]
    )

  // =======================================================
  // URL
  // =======================================================

  const construirUrl =
    useCallback(
      (
        recurso,
        extras = {}
      ) => {
        const params =
          new URLSearchParams()

        params.set(
          'recurso',
          recurso
        )

        params.set(
          'nit',
          nit
        )

        Object.entries(
          extras
        ).forEach(
          ([
            key,
            value,
          ]) => {
            if (
              value !==
                null &&
              value !==
                undefined &&
              texto(
                value
              )
            ) {
              params.set(
                key,
                value
              )
            }
          }
        )

        return `${API_URL}?${params.toString()}`
      },
      [
        nit,
      ]
    )

  // =======================================================
  // POST
  // =======================================================

  const postCaja =
    useCallback(
      async (
        payload
      ) => {
        return fetchJsonSeguro(
          API_URL,
          {
            method:
              'POST',

            headers: {
              'Content-Type':
                'application/json',
            },

            body:
              JSON.stringify({
                ...payload,

                nit,

                usuario:
                  usuarioOperacion,
              }),
          }
        )
      },
      [
        nit,
        usuarioOperacion,
      ]
    )

  // =======================================================
  // CARGAR PARÁMETROS
  // =======================================================

  const cargarParametros =
    useCallback(
      async () => {
        const data =
          await fetchJsonSeguro(
            construirUrl(
              'parametros'
            )
          )

        setConceptos(
          data?.data
            ?.conceptos ||
          []
        )

        setMediosPago(
          data?.data
            ?.medios_pago ||
          []
        )

        setConvenios(
          data?.data
            ?.convenios ||
          []
        )

        if (
          data
            ?.empresa
        ) {
          if (
            data.empresa.nombre
          ) {
            setEmpresaNombre(
              data.empresa.nombre
            )
          }

          if (
            data.empresa.nit
          ) {
            setNit(
              data.empresa.nit
            )
          }

          setEmpresaDatos({
            direccion:
              data.empresa.direccion ||
              '',
            telefono:
              data.empresa.telefono ||
              '',
            email_principal:
              data.empresa.email_principal ||
              '',
          })
        }
      },
      [
        construirUrl,
      ]
    )

  // =======================================================
  // CARGAR CUENTAS
  // =======================================================

  const cargarCuentas =
    useCallback(
      async () => {
        if (
          !nit
        ) {
          return
        }

        const data =
          await fetchJsonSeguro(
            construirUrl(
              'cuentas',
              {
                q:
                  busqueda,
                pagina: paginaCuentas,
                por_pagina: porPaginaCuentas,
                estado,
                categoria,
                concepto_id: conceptoFiltro,
              }
            )
          )

        setTotalCuentas(Number(data?.total || 0))
        setHayMasCuentas(Boolean(data?.hay_mas))
        setCuentas(
          Array.isArray(
            data?.data
          )
            ? data.data
            : []
        )
      },
      [
        nit,
        construirUrl,
        busqueda,
        paginaCuentas,
        porPaginaCuentas,
        estado,
        categoria,
        conceptoFiltro,
      ]
    )
    // =======================================================
// CARGAR INGRESOS LIBRES
// =======================================================

const cargarIngresosLibres =
  useCallback(
    async () => {
      if (
        !nit
      ) {
        return
      }

      setCargandoIngresosLibres(
        true
      )

      try {
        const data =
          await fetchJsonSeguro(
            construirUrl(
              'ingresos_libres',
              {
                buscar: busqueda,
                fecha_inicio: fechaOtrosDesde,
                fecha_fin: fechaOtrosHasta,
              }
            )
          )

        setIngresosLibres(
          Array.isArray(
            data?.data
          )
            ? data.data
            : []
        )
        setResumenOtros(data?.resumen_otros_ingresos||{total:0,cantidad:0})
      } catch (
        errorIngresos
      ) {
        console.error(
          'Error cargando ingresos libres:',
          errorIngresos
        )

        setIngresosLibres(
          []
        )

        setError(
          errorIngresos
            ?.message ||
          'No fue posible consultar los otros ingresos.'
        )
      } finally {
        setCargandoIngresosLibres(
          false
        )
      }
    },
    [
      nit,
      construirUrl,
      busqueda,
      fechaOtrosDesde,
      fechaOtrosHasta,
    ]
  )
  // =======================================================
  // RESUMEN
  // =======================================================

  const cargarResumen =
    useCallback(
      async () => {
        const hoy =
          hoyColombia()

        const data =
          await fetchJsonSeguro(
            construirUrl(
              'resumen',
              {
                fecha_inicio:
                  hoy,

                fecha_fin:
                  hoy,
              }
            )
          )

        setResumenDia(
          data?.data ||
          {}
        )
      },
      [
        construirUrl,
      ]
    )

  // =======================================================
  // CARGA INICIAL
  // =======================================================

  const cargarTodo =
    useCallback(
      async () => {
        if (
          !nit
        ) {
          return
        }

        setCargando(
          true
        )

        setError('')

        try {
          await Promise.all([
            cargarParametros(),
            cargarCuentas(),
            cargarResumen(),
          ])
        } catch (
          errorCarga
        ) {
          console.error(
            errorCarga
          )

          setError(
            errorCarga.message
          )
        } finally {
          setCargando(
            false
          )
        }
      },
      [
        nit,
        cargarParametros,
        cargarCuentas,
        cargarResumen,
      ]
    )

  useEffect(
    () => {
      if (
        !sesionLista ||
        !nit
      ) {
        return
      }

      cargarTodo()
    },
    [
      sesionLista,
      nit,
      cargarTodo,
    ]
  )

  // =======================================================
  // BÚSQUEDA AUTOMÁTICA CUENTAS
  // =======================================================

  useEffect(() => { setPaginaCuentas(1) }, [busqueda, estado, categoria, conceptoFiltro])

  useEffect(
    () => {
      if (
        !nit
      ) {
        return
      }

      const timer =
        setTimeout(
          () => {
            cargarCuentas()
              .catch(
                errorBusqueda => {
                  setError(
                    errorBusqueda.message
                  )
                }
              )
          },
          350
        )

      return () =>
        clearTimeout(
          timer
        )
    },
    [
      busqueda,
      nit,
      cargarCuentas,
    ]
  )
  // =======================================================
// CARGA AUTOMÁTICA INGRESOS LIBRES
// =======================================================

useEffect(
  () => {
    if (
      !nit ||
      tipoConsulta ===
        'OBLIGACIONES'
    ) {
      return
    }

    const timer =
      setTimeout(
        () => {
          cargarIngresosLibres()
        },
        350
      )

    return () =>
      clearTimeout(
        timer
      )
  },
  [
    nit,
    tipoConsulta,
    busqueda,
    cargarIngresosLibres,
  ]
)
  // =======================================================
  // CONCEPTOS INGRESO
  // =======================================================

  const conceptosIngreso =
    useMemo(
      () =>
        conceptos.filter(
          item =>
            [
              'INGRESO',
              'AMBOS',
            ].includes(
              mayusculas(
                item.naturaleza
              )
            )
        ),
      [
        conceptos,
      ]
    )

  // =======================================================
  // FILTRO LOCAL
  // =======================================================

  const cuentasFiltradas =
    useMemo(
      () => {
        return cuentas.filter(
          cuenta => {
            if (
              estado &&
              mayusculas(
                cuenta.estado
              ) !==
                estado
            ) {
              return false
            }

            if (
              categoria &&
              !obtenerCategoriasCuenta(
                cuenta
              ).includes(
                categoria
              )
            ) {
              return false
            }

            if (
              conceptoFiltro &&
              !cuentaTieneConcepto(
                cuenta,
                conceptoFiltro
              )
            ) {
              return false
            }

            return true
          }
        )
      },
      [
        cuentas,
        estado,
        categoria,
        conceptoFiltro,
      ]
    )
    // =======================================================
// FILTRO LOCAL INGRESOS LIBRES
// =======================================================

const ingresosLibresFiltrados =
  useMemo(
    () => {
      return ingresosLibres.filter(
        recibo => {
          // ===============================================
          // SOLO REFUERZOS
          // ===============================================

          if(tipoConsulta==='OTROS_INGRESOS' &&
            normalizarComparacion(recibo?.concepto?.nombre||recibo?.descripcion)==='REFUERZO PRACTICO')
            return false

          if (
            tipoConsulta ===
            'REFUERZOS'
          ) {
            const nombreConcepto =
              normalizarComparacion(
                recibo
                  ?.concepto
                  ?.nombre ||
                recibo
                  ?.descripcion
              )

            if (
              nombreConcepto !==
              'REFUERZO PRACTICO'
            ) {
              return false
            }
          }

          // ===============================================
          // CATEGORÍA
          // ===============================================

          if (
            categoria &&
            mayusculas(
              recibo?.categoria
            ) !==
              categoria
          ) {
            return false
          }

          // ===============================================
          // CONCEPTO
          // ===============================================

          if (
            conceptoFiltro &&
            String(
              recibo?.concepto_id
            ) !==
              String(
                conceptoFiltro
              )
          ) {
            return false
          }

          return true
        }
      )
    },
    [
      ingresosLibres,
      tipoConsulta,
      categoria,
      conceptoFiltro,
    ]
  )

  // =======================================================
  // OPCIONES PAGADO POR
  // =======================================================

  const opcionesPagadoPor =
    useMemo(
      () => {
        const opciones = [
          {
            value:
              'APRENDIZ',

            label:
              'APRENDIZ',
          },
        ]

        if (
          esCuentaConvenio(
            cuentaPago
          )
        ) {
          opciones.push({
            value:
              'CONVENIO',

            label:
              'CONVENIO',
          })
        }

        opciones.push({
          value:
            'TERCERO',

          label:
            'TERCERO',
        })

        return opciones
      },
      [
        cuentaPago,
      ]
    )

  // =======================================================
  // BÚSQUEDA MATRÍCULA PARA NUEVO CONCEPTO
  // =======================================================

  useEffect(
    () => {
      if (
        !nit ||
        texto(
          buscarMatricula
        ).length <
          2
      ) {
        setMatriculasEncontradas(
          []
        )

        return
      }

      const timer =
        setTimeout(
          async () => {
            try {
              setBuscandoMatricula(
                true
              )

              const data =
                await fetchJsonSeguro(
                  construirUrl(
                    'buscar_aprendices',
                    {
                      q:
                        buscarMatricula,
                    }
                  )
                )

              setMatriculasEncontradas(
                Array.isArray(
                  data?.data
                )
                  ? data.data
                  : []
              )
            } catch (
              errorBuscar
            ) {
              setError(
                errorBuscar.message
              )
            } finally {
              setBuscandoMatricula(
                false
              )
            }
          },
          350
        )

      return () =>
        clearTimeout(
          timer
        )
    },
    [
      buscarMatricula,
      nit,
      construirUrl,
    ]
  )

  // =======================================================
  // ABRIR NUEVO CONCEPTO
  // =======================================================

  function abrirNuevoConcepto(
    matricula
  ) {
    setMatriculaConcepto(
      matricula
    )

    setFormConcepto({
      concepto_id:
        '',

      valor_total:
        '',

      origen_pago:
        matricula
          ?.convenio
          ? 'CONVENIO'
          : 'DIRECTO',

      convenio_id:
        '',

      descripcion:
        '',

      observaciones:
        '',
    })

    setDrawerConcepto(
      true
    )

    setBuscarMatricula('')
    setMatriculasEncontradas([])
    setError('')
    setMensaje('')
  }

  // =======================================================
  // CREAR OBLIGACIÓN
  // =======================================================

  async function crearObligacion() {
    if (
      !matriculaConcepto?.id
    ) {
      return
    }

    if (
      !formConcepto
        .concepto_id
    ) {
      setError(
        'Seleccione el concepto.'
      )

      return
    }

    const valor =
      Number(
        formConcepto
          .valor_total
      )

    if (
      !Number.isFinite(
        valor
      ) ||
      valor <=
        0
    ) {
      setError(
        'Ingrese un valor válido.'
      )

      return
    }

    setProcesando(
      true
    )

    setError('')
    setMensaje('')

    try {
      const data =
        await postCaja({
          accion:
            'crear_cuenta',

          matricula_id:
            matriculaConcepto.id,

          concepto_id:
            formConcepto
              .concepto_id,

          valor_total:
            valor,

          convenio_id:
            formConcepto
              .convenio_id ||
            null,

          origen_pago:
            formConcepto
              .origen_pago,

          descripcion:
            formConcepto
              .descripcion,

          observaciones:
            formConcepto
              .observaciones,
        })

      setMensaje(
        data?.message ||
        'Obligación creada correctamente.'
      )

      setDrawerConcepto(
        false
      )

      setMatriculaConcepto(
        null
      )

      await cargarCuentas()
    } catch (
      errorCrear
    ) {
      setError(
        errorCrear.message
      )
    } finally {
      setProcesando(
        false
      )
    }
  }

  // =======================================================
  // REGISTRAR PAGO
  // =======================================================

  function abrirRegistrarPago(cuenta) {
    setCuentaPago(cuenta)

    const esConvenio =
      esCuentaConvenio(
        cuenta
      )

    setFormPago({
      medio_pago_id: '',
      valor: '',
      pagado_por:
        esConvenio
          ? 'CONVENIO'
          : 'APRENDIZ',
      nombre_pagador:
        esConvenio
          ? (
              cuenta?.convenio?.nombre ||
              cuenta?.aprendiz?.convenio ||
              ''
            )
          : nombreCompletoCuenta(
              cuenta
            ),
      documento_pagador:
        esConvenio
          ? (
              cuenta?.convenio?.documento ||
              ''
            )
          : (
              cuenta?.documento ||
              cuenta?.aprendiz?.documento ||
              ''
            ),
      entidad_financiera: '',
      fecha: new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date()),
      motivo_registro_anterior: '',
      observaciones: '',
    })

    setError('')
    setMensaje('')
    setDrawerPago(true)
  }

  function cerrarDrawerPago() {
    if (procesando) {
      return
    }

    setDrawerPago(false)
    setCuentaPago(null)
  }

  async function consultarDetalleCuenta(
    cuentaId
  ) {
    const data =
      await fetchJsonSeguro(
        construirUrl(
          'detalle_cuenta',
          {
            cuenta_id:
              cuentaId,
          }
        )
      )

    return (
      data?.data ||
      null
    )
  }

  async function abrirDetalleCuenta(
    cuenta
  ) {
    if (
      !cuenta?.id
    ) {
      return
    }

    setCargandoDetalle(
      true
    )

    setError('')
    setMensaje('')

    try {
      const detalle =
        await consultarDetalleCuenta(
          cuenta.id
        )

      setDetalleFinanciero(
        detalle
      )

      setDrawerDetalle(
        true
      )
    } catch (
      errorDetalle
    ) {
      console.error(
        'Error consultando detalle financiero:',
        errorDetalle
      )

      setError(
        errorDetalle?.message ||
        'No fue posible consultar el detalle financiero.'
      )
    } finally {
      setCargandoDetalle(
        false
      )
    }
  }

  function cerrarDrawerDetalle() {
    if (reciboHistoricoEditando || reciboParaAnular || procesando) return
    setDrawerDetalle(false)
    setDetalleFinanciero(null)
  }

  function cerrarModalCorreccion() {
    if (procesando) return
    setReciboHistoricoEditando(null)
    setErrorCorreccionRecibo('')
  }

  function abrirModalCorreccion(recibo) {
    if (procesando || mayusculas(recibo?.estado) !== 'ACTIVO') return
    setErrorCorreccionRecibo('')
    setReciboHistoricoEditando(recibo)
    setCorreccionHistorica({
      fecha: recibo.fecha || '',
      medio_pago_id: String(recibo.medio_pago_id || ''),
      referencia_pago: recibo.referencia_pago || '',
      valor:String(recibo.valor??''),
      motivo: ''
    })
  }

  function abrirAnulacionRecibo(recibo) {
    if (procesando || mayusculas(recibo?.estado)!=='ACTIVO') return
    setReciboParaAnular(recibo)
    setMotivoAnulacionRecibo('')
    setErrorAnulacionRecibo('')
  }

  function cerrarAnulacionRecibo() {
    if (procesando) return
    setReciboParaAnular(null)
    setMotivoAnulacionRecibo('')
    setErrorAnulacionRecibo('')
  }

  async function confirmarAnulacionRecibo() {
    if (!reciboParaAnular || procesando) return
    const motivo=motivoAnulacionRecibo.trim()
    if (motivo.length<8) {
      setErrorAnulacionRecibo('Explique el motivo de anulación con al menos 8 caracteres.')
      return
    }
    setProcesando(true)
    setErrorAnulacionRecibo('')
    try {
      await postCaja({
        accion:'anular_recibo',
        recibo_id:reciboParaAnular.id,
        motivo,
      })
      const cuentaId=detalleFinanciero?.cuenta?.id
      // La anulación ya fue registrada: no repetirla si falla la recarga.
      setReciboParaAnular(null)
      setMotivoAnulacionRecibo('')
      setMensaje('Recibo anulado. El consecutivo se conserva y no se incluye como ingreso ni abono activo.')
      if (cuentaId) {
        try { setDetalleFinanciero(await consultarDetalleCuenta(cuentaId)) }
        catch (errorActualizacion) {
          setError('La anulación se guardó, pero no se pudo actualizar el detalle. Cierre y vuelva a abrirlo.')
        }
      }
      try { await cargarCuentas() } catch (errorListado) {
        setError('La anulación se guardó, pero no se pudo actualizar la lista. Pulse Actualizar.')
      }
    } catch (errorAnulacion) {
      setErrorAnulacionRecibo(errorAnulacion?.message||'No fue posible anular el recibo.')
    } finally {
      setProcesando(false)
    }
  }

  function imprimirRecibo(
    recibo,
    detalle
  ) {
    if (
      !recibo ||
      !detalle?.cuenta
    ) {
      setError(
        'No fue posible preparar el recibo para impresión.'
      )

      return
    }

    const cuenta =
      detalle.cuenta

    const recibosActivos =
      (
        Array.isArray(
          detalle?.recibos
        )
          ? detalle.recibos
          : []
      )
        .filter(
          item =>
            mayusculas(
              item?.estado
            ) ===
            'ACTIVO'
        )
        .slice()
        .sort(
          (
            a,
            b
          ) => {
            const fechaA =
              new Date(
                a?.created_at ||
                `${a?.fecha || '1900-01-01'}T00:00:00`
              ).getTime()

            const fechaB =
              new Date(
                b?.created_at ||
                `${b?.fecha || '1900-01-01'}T00:00:00`
              ).getTime()

            if (
              fechaA !==
              fechaB
            ) {
              return (
                fechaA -
                fechaB
              )
            }

            return (
              Number(
                a?.id ||
                0
              ) -
              Number(
                b?.id ||
                0
              )
            )
          }
        )

    const historialHastaRecibo =
      []

    let totalAbonadoAlRecibo =
      0

    for (
      const item of
        recibosActivos
    ) {
      historialHastaRecibo.push(
        item
      )

      totalAbonadoAlRecibo +=
        Number(
          item?.valor ||
          0
        )

      if (
        String(
          item?.id
        ) ===
        String(
          recibo?.id
        )
      ) {
        break
      }
    }

    const reciboEncontrado =
      historialHastaRecibo.some(
        item =>
          String(
            item?.id
          ) ===
          String(
            recibo?.id
          )
      )

    if (
      !reciboEncontrado &&
      mayusculas(
        recibo?.estado
      ) ===
      'ACTIVO'
    ) {
      historialHastaRecibo.push(
        recibo
      )

      totalAbonadoAlRecibo +=
        Number(
          recibo?.valor ||
          0
        )
    }

    const valorTotal =
      Number(
        cuenta?.valor_total ||
        0
      )

    const saldoAlRecibo =
      Math.max(
        0,
        valorTotal -
        totalAbonadoAlRecibo
      )

    const consecutivo = numeroReciboCaja(recibo)

    const nombreAprendiz =
      nombreCompletoCuenta(
        cuenta
      )

    const documentoAprendiz =
      cuenta?.documento ||
      cuenta?.aprendiz?.documento ||
      '-'

    const direccionAprendiz =
      cuenta?.aprendiz?.direccion ||
      '-'

    const telefonoAprendiz =
      cuenta?.aprendiz?.celular ||
      '-'

    const matricula =
      cuenta?.consecutivo_matricula ||
      '-'

    const categorias =
      textoCategoriasCuenta(
        cuenta
      )

    const origen =
      esCuentaConvenio(
        cuenta
      )
        ? 'CONVENIO'
        : 'DIRECTO'

    const origenNombre =
      origenCuentaVisible(
        cuenta,
        empresaNombre
      )

    const medioPago =
      nombreMedioPagoVisible(
        recibo
          ?.medio_pago
          ?.nombre
      ) ||
      recibo
        ?.medio_pago
        ?.nombre ||
      '-'

    const detalles =
      Array.isArray(
        cuenta?.detalles
      )
        ? cuenta.detalles
        : []

    const filasDetalles =
      detalles.length > 0
        ? detalles
            .map(
              detalleItem => {
                const concepto =
                  detalleItem?.concepto?.nombre ||
                  detalleItem?.descripcion ||
                  'CONCEPTO'

                const categoriaDetalle =
                  (Array.isArray(detalleItem?.categorias)
                    ? detalleItem.categorias
                    : []
                  ).join(' / ') ||
                  categorias ||
                  '-'

                return `
                  <tr>
                    <td>${escaparHtml(concepto)}</td>
                    <td>${escaparHtml(categoriaDetalle)}</td>
                    <td class="money">${escaparHtml(
                      formatearMoneda(detalleItem?.valor)
                    )}</td>
                  </tr>
                `
              }
            )
            .join('')
        : `
            <tr>
              <td>OBLIGACIÓN</td>
              <td>${escaparHtml(categorias)}</td>
              <td class="money">${escaparHtml(
                formatearMoneda(valorTotal)
              )}</td>
            </tr>
          `
    const filasHistorial =
      historialHastaRecibo.length >
      0
        ? historialHastaRecibo
            .map(
              item => {
                const consecutivoItem = numeroReciboCaja(item)

                const medioItem =
                  nombreMedioPagoVisible(
                    item
                      ?.medio_pago
                      ?.nombre
                  ) ||
                  item
                    ?.medio_pago
                    ?.nombre ||
                  '-'

                return `
                  <tr>
                    <td>${escaparHtml(
                      consecutivoItem
                    )}</td>
                    <td>${escaparHtml(
                      formatearFecha(
                        item?.fecha
                      )
                    )}</td>
                    <td>${escaparHtml(
                      medioItem
                    )}</td>
                    <td class="money">${escaparHtml(
                      formatearMoneda(
                        item?.valor
                      )
                    )}</td>
                  </tr>
                `
              }
            )
            .join('')
        : `
            <tr>
              <td colspan="4" class="center">SIN PAGOS REGISTRADOS</td>
            </tr>
          `

    const construirCopia =
      copia => `
        <section class="receipt">
          <div class="receipt-card">
            <header class="receipt-header">
              <div class="brand">
                <div class="title">RECIBO DE CAJA</div>
                <div class="company">${escaparHtml(empresaNombre || 'CEA')}</div>
                <div class="nit">NIT ${escaparHtml(nit || '-')}</div>
                <div class="copy">${escaparHtml(copia)}</div>
              </div>
              <div class="receipt-number">
                <div class="receipt-number-label">RECIBO N.º</div>
                <div class="receipt-number-value">${escaparHtml(consecutivo)}</div>
              </div>
            </header>

            <div class="identity-wrap">
              <div class="identity-grid">
                <div><span class="label">Fecha:</span>${escaparHtml(formatearFecha(recibo?.fecha))}</div>
                <div class="identity-right"><span class="label">Matrícula:</span>${escaparHtml(matricula)}</div>
                <div><span class="label">Nombre:</span>${escaparHtml(nombreAprendiz)}</div>
                <div class="identity-right"><span class="label">Documento:</span>${escaparHtml(documentoAprendiz)}</div>
                <div><span class="label">Dirección:</span>${escaparHtml(direccionAprendiz)}</div>
                <div class="identity-right"><span class="label">Teléfono:</span>${escaparHtml(telefonoAprendiz)}</div>
              </div>
            </div>

            <div class="section-block">
              <div class="section-title">DETALLE DE LA OBLIGACIÓN</div>
            <table class="detail-table">
              <thead><tr><th>Concepto</th><th>Categoría</th><th class="money">Valor</th></tr></thead>
              <tbody>
                ${filasDetalles}
                <tr class="summary-row"><th colspan="2">Total</th><td class="money strong">${escaparHtml(formatearMoneda(valorTotal))}</td></tr>
                <tr class="summary-row"><th colspan="2">Abono</th><td class="money strong">${escaparHtml(formatearMoneda(totalAbonadoAlRecibo))}</td></tr>
                <tr class="summary-row"><th colspan="2">Saldo</th><td class="money strong">${escaparHtml(formatearMoneda(saldoAlRecibo))}</td></tr>
              </tbody>
            </table>
            </div>

            <div class="section-block">
              <div class="section-title">HISTORIAL DE PAGOS</div>
              <table class="history-table">
              <thead><tr><th>Recibo</th><th>Fecha</th><th>Medio de pago</th><th class="money">Valor pagado</th></tr></thead>
                <tbody>${filasHistorial}</tbody>
              </table>
            </div>

            <div class="origin-block">
              <div class="origin"><span class="label">Origen:</span>${escaparHtml(origen)} <span class="origin-name">${escaparHtml(origenNombre)}</span></div>
            </div>

            <div class="signatures-block">
              <div class="signatures">
                <div><div class="signature-line"></div>FIRMA PAGADOR</div>
                <div><div class="signature-line"></div>RECIBIDO POR<div class="signature-name">${escaparHtml(usuarioOperacion || '-')}</div></div>
              </div>
            </div>

            <footer class="cea-footer">
              ${[
                empresaDatos?.direccion,
                empresaDatos?.telefono,
                empresaDatos?.email_principal,
              ]
                .filter(Boolean)
                .map(escaparHtml)
                .join(' · ')}
            </footer>
          </div>
        </section>
      `
    const ventana =
      window.open(
        '',
        '_blank',
        'width=1200,height=760'
      )

    if (
      !ventana
    ) {
      setError(
        'El navegador bloqueó la ventana de impresión. Permita ventanas emergentes para este sitio.'
      )

      return
    }

    ventana.document.open()

    ventana.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8">
          <title>${escaparHtml(
            consecutivo
          )}</title>

          <style>
            * { box-sizing: border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
            html, body { margin:0; padding:0; font-family:Arial,Helvetica,sans-serif; color:#17202A; background:#E5E7EB; }
            body { padding:18px 0 32px; }
            .center { text-align:center; }
            .toolbar { width:min(216mm,calc(100vw - 32px)); margin:0 auto 12px; display:flex; justify-content:flex-end; gap:8px; }
            .toolbar button { min-height:34px; padding:7px 13px; border-radius:8px; cursor:pointer; font-size:12px; font-weight:700; }
            .btn-print { background:#2F6F89; border:1px solid #2F6F89; color:#FFF; }
            .btn-print:hover { background:#24586D; border-color:#24586D; }
            .btn-close { background:#FFF; border:1px solid #CBD5E1; color:#475569; }
            .btn-close:hover { background:#F1F5F9; }
            .grid { display:flex; flex-direction:column; width:216mm; height:279mm; margin:0 auto; background:#FFF; box-shadow:0 4px 18px rgba(15,23,42,.18); }
            .receipt { width:100%; height:132mm; padding:5mm 7mm; display:flex; align-items:center; justify-content:center; }
            .receipt + .receipt { border-top:1px dashed #94A3B8; }
            .receipt-card { width:100%; max-height:122mm; border:1px solid #64748B; border-radius:10px; overflow:hidden; background:#FFF; }
            .receipt-header { position:relative; border-bottom:1px solid #94A3B8; }
            .brand { width:100%; text-align:center; padding:6px 8px 8px; }
            .title { font-size:13px; font-weight:900; }
            .company { margin-top:1px; font-size:8.5px; font-weight:800; }
            .nit,.copy { margin-top:1px; font-size:6.8px; color:#475569; }
            .receipt-number { position:absolute; top:50%; right:7px; transform:translateY(-50%); display:flex; flex-direction:column; align-items:center; justify-content:center; padding:2px 0; background:transparent; }
            .receipt-number-label { font-size:7px; font-weight:800; color:#475569; }
            .receipt-number-value { margin-top:3px; padding:3px 8px; min-width:32mm; text-align:center; border:1px solid #94A3B8; border-radius:8px; font-size:12px; font-weight:900; background:#FFF; }
            .identity-wrap { margin:5px 6px 0; border:1px solid #CBD5E1; border-radius:7px; overflow:hidden; }
            .identity-grid { display:grid; grid-template-columns:minmax(0,1.55fr) minmax(0,0.75fr); gap:4px 8px; padding:5px 7px; font-size:7.5px; }
            .identity-right { padding-left:18px; }
            .label { font-weight:800; margin-right:4px; }
            .section-block { margin:6px 6px 0; border:1px solid #CBD5E1; border-radius:7px; overflow:hidden; background:#FFFFFF; }
            .section-title { padding:4px 6px; text-align:center; font-size:9px; font-weight:900; background:#FFFFFF; color:#263746; border-bottom:1px solid #CBD5E1; }
            table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:7px; line-height:1.1; }
            th,td { border-right:1px solid #CBD5E1; border-bottom:1px solid #CBD5E1; padding:3px 4px; min-height:16px; vertical-align:middle; overflow-wrap:anywhere; }
            th { text-align:left; font-weight:800; background:#E5E7EB; color:#263746; }
            th:last-child,td:last-child { border-right:0; }
            .detail-table th:nth-child(2),.detail-table td:nth-child(2) { width:23%; }
            .detail-table th:nth-child(3),.detail-table td:nth-child(3) { width:25%; }
            .history-table th:nth-child(1) { width:22%; }
            .history-table th:nth-child(2) { width:19%; }
            .history-table th:nth-child(4) { width:24%; }
            .money { text-align:right; white-space:nowrap; }
            .strong { font-weight:900; }
            .summary-row th { text-align:right; background:#FAFAFA; }
            .origin-block { margin:6px 6px 0; padding:4px 7px; border:1px solid #CBD5E1; border-radius:7px; background:#FFFFFF; }
            .origin { font-size:7px; }
            .origin-name { margin-left:8px; color:#475569; }
            .signatures-block { margin-top:auto; padding:5px 7px 4px; }
            .signatures { display:grid; grid-template-columns:1fr 1fr; gap:20mm; text-align:center; font-size:6.5px; color:#334155; }
            .signature-line { width:70%; margin:8px auto 2px; border-top:1px solid #475569; }
            .signature-name { margin-top:1px; font-size:5.8px; font-weight:700; color:#475569; }
            .cea-footer { min-height:12px; border-top:1px solid #CBD5E1; padding:2px 6px; text-align:center; font-size:6.2px; font-weight:700; color:#475569; }
            /* Una hoja carta vertical: copia aprendiz y copia CEA,
               cada una ocupa media carta física (215.9 x 139.7 mm). */
            @page { size: letter portrait; margin: 0; }

            @media print {
              html, body {
                width: 215.9mm; height: 279.4mm; margin: 0 !important;
                padding: 0 !important; background: #FFF;
              }
              .toolbar { display: none !important; }
              .grid {
                width: 215.9mm; height: 279.4mm; margin: 0; padding: 0;
                display: flex; flex-direction: column; box-shadow: none;
                overflow: hidden;
              }
              .receipt {
                width: 215.9mm; height: 139.7mm;
                min-width: 215.9mm; max-width: 215.9mm;
                min-height: 139.7mm; max-height: 139.7mm;
                margin: 0; padding: 5mm 7mm;
                display: flex; align-items: stretch; justify-content: center;
                break-inside: avoid; page-break-inside: avoid;
              }
              .receipt + .receipt {
                border-left: 0; border-top: .25mm dashed #94A3B8;
              }
              .receipt-card {
                width: 100%; height: 129.7mm; min-height: 129.7mm;
                max-height: 129.7mm; display: flex; flex-direction: column;
                border-radius: 2mm;
              }
              /* Tinta negra para legibilidad en impresoras monocromas. */
              .receipt-card, .receipt-card * { color: #000 !important; }
              .title { font-size: 16px; }
              .company { font-size: 11px; }
              .nit,.copy { font-size: 9px; }
              .receipt-number-label { font-size: 9px; }
              .receipt-number-value { font-size: 15px; }
              .brand { padding: 2mm 3mm; }
              .receipt-number { padding: 1mm 2mm; }
              .identity-wrap { margin: 2mm 2mm 0; border-radius: 1.8mm; }
              .identity-grid { padding: 1.8mm 3mm; gap: 1mm 4mm; font-size: 10.7px; line-height: 1.16; }
              .identity-right { padding-left: 3mm; }
              .section-block { margin: 1.7mm 2mm 0; }
              .section-title { padding: 1mm 2mm; font-size: 10.8px; }
              table { font-size: 10px; line-height: 1.12; }
              th,td { padding: .85mm 1.2mm; }
              .origin-block { margin: 1.7mm 2mm 0; padding: 1mm 2mm; }
              .origin { font-size: 10px; }
              .signatures-block { margin-top: auto; padding: 1.4mm 3mm 1mm; }
              .signatures { font-size: 9px; }
              .signature-name { font-size: 8px; }
              .signature-line { margin-top: 2mm; }
              .cea-footer { font-size: 8.7px; padding: .8mm 2mm; }
            }
          </style>
        </head>

        <body>
          <div class="toolbar">
            <button
              class="btn-print"
              onclick="window.print()"
            >
              IMPRIMIR
            </button>

            <button
              class="btn-close"
              onclick="window.close()"
            >
              CERRAR
            </button>
          </div>

          <main class="grid">
            ${construirCopia(
              'COPIA APRENDIZ'
            )}

            ${construirCopia(
              'COPIA CEA'
            )}
          </main>
        </body>
      </html>
    `)

    ventana.document.close()
    ventana.focus()
  }

  // Corrección atómica: solo disponible para obligaciones íntegramente pagadas
  // por un único recibo multiconcepto. La API revalida todo bajo bloqueo.
  const recibosActivosDetalle = (detalleFinanciero?.recibos || [])
    .filter(r => mayusculas(r.estado) === 'ACTIVO')
  const componentesCuentaDetalle = detalleFinanciero?.cuenta?.detalles || detalleFinanciero?.detalles || []
  const admiteCorreccionConjunta = (
    detalleFinanciero?.cuenta?.estado === 'PAZ_Y_SALVO' &&
    recibosActivosDetalle.length === 1 &&
    componentesCuentaDetalle.length >= 2 &&
    Number(recibosActivosDetalle[0]?.valor) === Number(detalleFinanciero?.cuenta?.valor_total)
  )
  const totalCorreccionConjunta = componentesCuentaDetalle.reduce((acc,d) => {
    const valor = valoresCorreccionConjunta[String(d.id)]
    return acc + (valor === '' || valor === undefined ? 0 : Number(valor))
  }, 0)
  const valoresCorreccionValidos = componentesCuentaDetalle.length >= 2 &&
    componentesCuentaDetalle.every(d => {
      const valor = valoresCorreccionConjunta[String(d.id)]
      return valor !== '' && valor !== undefined && Number.isFinite(Number(valor)) &&
        Number(valor) >= 0 && Math.round(Number(valor)*100) === Number(valor)*100
    }) && Number.isFinite(totalCorreccionConjunta) && totalCorreccionConjunta > 0

  function abrirCorreccionConjunta() {
    if (procesando || !admiteCorreccionConjunta) return
    setReciboCorreccionConjunta(recibosActivosDetalle[0])
    setValoresCorreccionConjunta(Object.fromEntries(
      componentesCuentaDetalle.map(d => [String(d.id), String(d.valor)])
    ))
    setMotivoCorreccionConjunta('')
    setConfirmacionCorreccionConjunta(false)
    setErrorCorreccionConjunta('')
    setModalCorreccionConjunta(true)
  }
  function cerrarCorreccionConjunta() {
    if (procesando) return
    setModalCorreccionConjunta(false)
    setReciboCorreccionConjunta(null)
    setErrorCorreccionConjunta('')
  }
  async function guardarCorreccionConjunta() {
    const cuentaId = detalleFinanciero?.cuenta?.id
    if (procesando || !cuentaId || !reciboCorreccionConjunta ||
        !valoresCorreccionValidos || motivoCorreccionConjunta.trim().length < 8 ||
        !confirmacionCorreccionConjunta) return
    if (totalCorreccionConjunta === Number(detalleFinanciero.cuenta.valor_total) &&
        componentesCuentaDetalle.every(d => Number(valoresCorreccionConjunta[String(d.id)]) === Number(d.valor))) {
      setErrorCorreccionConjunta('No se modificó ningún importe.')
      return
    }
    setProcesando(true)
    setErrorCorreccionConjunta('')
    try {
      await fetchJsonSeguro('/api/admin/caja/correccion-conjunta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nit,
          cuenta_id: cuentaId,
          recibo_id: reciboCorreccionConjunta.id,
          componentes: componentesCuentaDetalle.map(d => ({
            id: d.id, valor: Number(valoresCorreccionConjunta[String(d.id)])
          })),
          valor_recibido: totalCorreccionConjunta,
          motivo: motivoCorreccionConjunta.trim(),
        }),
      })
      // La operación ya se guardó de forma atómica. Nunca volver a enviarla
      // por un fallo de actualización de pantalla.
      setModalCorreccionConjunta(false)
      setReciboCorreccionConjunta(null)
      setMensaje('Corrección conjunta guardada y auditada. El recibo y la obligación quedaron conciliados.')
      try { setDetalleFinanciero(await consultarDetalleCuenta(cuentaId)) }
      catch { setError('Corrección guardada. Cierre y abra nuevamente el detalle para actualizarlo.') }
      try { await cargarCuentas() }
      catch { setError('Corrección guardada. Pulse Actualizar para renovar la lista de obligaciones.') }
    } catch (error) {
      setErrorCorreccionConjunta(error?.message || 'No fue posible registrar la corrección conjunta.')
    } finally {
      setProcesando(false)
    }
  }

  function abrirCorreccionObligacion(){
    const detalles=detalleFinanciero?.cuenta?.detalles || detalleFinanciero?.detalles || []
    if(!detalles.length){setError('No se encontraron componentes de la obligación.');return}
    setValoresCorregirObligacion(Object.fromEntries(detalles.map(d=>[String(d.id),String(d.valor)])))
    setErrorCorregirObligacion('')
    setModalCorregirObligacion(true)
  }
  async function guardarCorreccionObligacion(){
    const cuenta=detalleFinanciero?.cuenta
    const detalles=cuenta?.detalles||detalleFinanciero?.detalles||[]
    if(!cuenta?.id||procesando)return
    setProcesando(true);setErrorCorregirObligacion('')
    try{
      await postCaja({accion:'corregir_valores_obligacion',cuenta_id:cuenta.id,
        componentes:detalles.map(d=>({id:d.id,valor:Number(valoresCorregirObligacion[String(d.id)])}))})
      setDetalleFinanciero(await consultarDetalleCuenta(cuenta.id))
      await cargarCuentas()
      setModalCorregirObligacion(false)
      setMensaje('Valores de la obligación actualizados.')
    }catch(e){setErrorCorregirObligacion(e.message||'No fue posible corregir la obligación.')}
    finally{setProcesando(false)}
  }

  async function guardarCorreccionHistorica() {
    if (!reciboHistoricoEditando) return
    if (correccionHistorica.motivo.trim().length < 8) {
      setErrorCorreccionRecibo('Indique una justificación de al menos ocho caracteres.')
      return
    }
    if (!correccionHistorica.medio_pago_id) {
      setErrorCorreccionRecibo('Seleccione el medio de pago correcto.')
      return
    }
    setProcesando(true)
    setErrorCorreccionRecibo('')
    try {
      const esHistorico = mayusculas(reciboHistoricoEditando.recibido_por) === 'MIGRACION'
      const cambiaValor=Number(correccionHistorica.valor)!==Number(reciboHistoricoEditando.valor)
      await postCaja({
        accion:esHistorico?'corregir_recibo_historico':
          cambiaValor?'corregir_valor_recibo':'corregir_medio_pago_recibo',
        recibo_id:reciboHistoricoEditando.id,
        ...(esHistorico?{fecha:correccionHistorica.fecha||null,
          referencia_pago:correccionHistorica.referencia_pago}:{}),
        ...(cambiaValor&&!esHistorico?{valor:Number(correccionHistorica.valor)}:{}),
        medio_pago_id:correccionHistorica.medio_pago_id,
        motivo:correccionHistorica.motivo.trim()
      })
      setDetalleFinanciero(await consultarDetalleCuenta(detalleFinanciero.cuenta.id))
      setReciboHistoricoEditando(null)
      setMensaje('Recibo corregido. Consulte el detalle financiero y los movimientos actualizados.')
      await cargarCuentas()
    } catch (err) {
      setErrorCorreccionRecibo(err.message || 'No fue posible corregir el recibo.')
    } finally {
      setProcesando(false)
    }
  }

  // El formulario de pago no debe abrirse si todavía no existe una
  // obligación liquidada. Se valida el desglose antes de modificar valores.
  async function abrirLiquidacion(cuenta) {
    if (!cuenta?.id || cargandoLiquidacion || procesando) return
    if (Number(cuenta.valor_total) !== 0 ||
        Number(cuenta.total_abonado || 0) !== 0 ||
        mayusculas(cuenta.estado) === 'ANULADA') {
      setError('Esta obligación no está disponible para liquidación inicial.')
      return
    }
    setCargandoLiquidacion(true)
    setError('')
    try {
      const detalle = await consultarDetalleCuenta(cuenta.id)
      const cuentaActual = detalle?.cuenta
      const componentes = Array.isArray(cuentaActual?.detalles)
        ? cuentaActual.detalles
        : Array.isArray(detalle?.detalles) ? detalle.detalles : []
      const recibos = Array.isArray(detalle?.recibos) ? detalle.recibos : []
      if (!cuentaActual || Number(cuentaActual.valor_total) !== 0 ||
          Number(cuentaActual.total_abonado || 0) !== 0 ||
          recibos.some(recibo => mayusculas(recibo.estado) === 'ACTIVO')) {
        throw new Error('La obligación cambió o ya tiene pagos. Actualice la información.')
      }
      if (!componentes.length || componentes.length > 2 ||
          componentes.some(d => String(d.concepto?.nombre || '').trim().toUpperCase() !== 'CURSO' || Number(d.valor) !== 0)) {
        throw new Error('La obligación debe tener uno o dos detalles de CURSO en cero para definir el precio.')
      }
      setModalLiquidacion({ ...cuentaActual, detalles: componentes })
      setValoresLiquidacion({})
      setMotivoLiquidacion('')
    } catch (err) {
      setError(err.message || 'No fue posible revisar la obligación para liquidarla.')
    } finally {
      setCargandoLiquidacion(false)
    }
  }

  async function guardarLiquidacion() {
    if (!modalLiquidacion?.id || procesando) return
    const valores = (modalLiquidacion.detalles || []).map(detalle => ({
      detalle_id: detalle.id, valor: Number(valoresLiquidacion[detalle.id] || 0)
    }))
    if (!valores.length || valores.some(v => !Number.isFinite(v.valor) || v.valor <= 0 ||
        Math.abs(v.valor*100-Math.round(v.valor*100)) > 0.000001) ||
        (incluirExamenLiquidacion && (!Number.isFinite(Number(valorExamenLiquidacion)) ||
        Number(valorExamenLiquidacion) <= 0))) {
      setError('Ingrese un valor válido por categoría y, si corresponde, para el examen médico.')
      return
    }
    setProcesando(true)
    setError('')
    try {
      const resultado = await postCaja({
        accion: 'definir_valor_curso', cuenta_id: modalLiquidacion.id,
        valores_curso: valores, incluye_examen_medico: incluirExamenLiquidacion,
        valor_examen_medico: incluirExamenLiquidacion ? Number(valorExamenLiquidacion) : 0,
        observaciones: motivoLiquidacion.trim(),
      })
      const cuentaActualizada = resultado?.data?.cuenta || null
      setModalLiquidacion(null)
      setValoresLiquidacion({})
      setMotivoLiquidacion('')
      setIncluirExamenLiquidacion(false)
      setValorExamenLiquidacion('')
      if (cuentaActualizada?.id) {
        abrirRegistrarPago(cuentaActualizada)
        setMensaje('Precio definido. Puede registrar el pago o cerrar esta ventana para hacerlo después.')
      } else {
        setMensaje('Precio definido. Actualice Caja para registrar el pago.')
      }
      await cargarCuentas()
    } catch (err) {
      setError(err.message || 'No fue posible definir el valor del curso.')
    } finally {
      setProcesando(false)
    }
  }

  async function registrarPago() {
    if (!cuentaPago?.id) {
      return
    }

    const valor =
      Number(formPago.valor)

    if (!texto(formPago.valor)) {
      setError('Ingrese el valor recibido.')
      return
    }

    if (!formPago.medio_pago_id) {
      setError('Seleccione el medio de pago.')
      return
    }

    if (!texto(formPago.pagado_por)) {
      setError('Seleccione quién realiza el pago.')
      return
    }

    if (!Number.isFinite(valor) || valor <= 0) {
      setError('Ingrese un valor recibido válido.')
      return
    }

    const saldoActual =
      Number(cuentaPago?.saldo || 0)

    if (valor > saldoActual) {
      setError('El valor recibido no puede superar el saldo pendiente.')
      return
    }

    setProcesando(true)
    setError('')
    setMensaje('')

    try {
      const data =
        await postCaja({
          accion: 'registrar_abono',
          cuenta_id: cuentaPago.id,
          medio_pago_id: formPago.medio_pago_id,
          valor,
          pagado_por: formPago.pagado_por,
          nombre_pagador: formPago.nombre_pagador,
          documento_pagador: formPago.documento_pagador,
          entidad_financiera: formPago.entidad_financiera,
          fecha: formPago.fecha,
          motivo_registro_anterior: formPago.motivo_registro_anterior,
          descripcion:
            cuentaPago?.descripcion ||
            cuentaPago?.concepto?.nombre ||
            'PAGO',
          observaciones: formPago.observaciones,
        })

      setMensaje(
        data?.message ||
        'Pago registrado correctamente.'
      )

      const cuentaPagadaId =
        cuentaPago.id

      setDrawerPago(false)
      setCuentaPago(null)

      await Promise.all([
        cargarCuentas(),
        cargarResumen(),
      ])

      try {
        const detalleActualizado =
          await consultarDetalleCuenta(
            cuentaPagadaId
          )

        if (
          detalleActualizado
        ) {
          setDetalleFinanciero(
            detalleActualizado
          )

          setDrawerDetalle(
            true
          )
        }
      } catch (
        errorDetalle
      ) {
        console.error(
          'Pago registrado, pero no fue posible cargar el detalle:',
          errorDetalle
        )
      }
    } catch (errorPago) {
      console.error('Error registrando pago:', errorPago)
      setError(
        errorPago?.message ||
        'No fue posible registrar el pago.'
      )
    } finally {
      setProcesando(false)
    }
  }

  // =======================================================
  // SESIÓN
  // =======================================================

  if (
    !sesionLista
  ) {
    return (
      <div
        className="
          min-h-screen
          flex
          items-center
          justify-center
          bg-gray-100
          text-gray-500
        "
      >
        <i className="fas fa-spinner fa-spin mr-2"></i>

        Cargando ingresos...
      </div>
    )
  }

  // =======================================================
  // RENDER
  // =======================================================

  return (
    <div
      className="
        min-h-screen
        bg-gradient-to-br
        from-gray-100
        to-gray-200
        p-4
        md:p-6
      "
    >
      <div
        className="max-w-7xl mx-auto overflow-hidden"
        style={{
          backgroundColor: ESTILO_CONTENEDORES.fondo,
          border: `${ESTILO_CONTENEDORES.grosorBorde}px solid ${ESTILO_CONTENEDORES.borde}`,
          borderRadius: `${ESTILO_CONTENEDORES.radio}px`,
          boxShadow: ESTILO_CONTENEDORES.sombra,
        }}
      >

        <EncabezadoModulo
          titulo="Registrar Ingresos"
          subtitulo="Pagos, abonos, refuerzos, exámenes médicos y otros conceptos."
          icono={HandCoins}
          rutaRegreso="/admin/caja"
          textoRegreso="Volver a Caja"
        />

        <div className="px-4 pb-4 pt-3 md:px-6 md:pb-6">
        {/* ==================================================
            MENSAJES
        ================================================== */}

        {error && (
          <div
            className="
              bg-red-50
              border
              border-red-300
              text-red-700
              rounded-xl
              p-3
              mb-4
              text-xs
            "
          >
            <i className="fas fa-exclamation-triangle mr-2"></i>

            {error}
          </div>
        )}

        {mensaje && (
          <div
            className="
              bg-emerald-50
              border
              border-emerald-300
              text-emerald-700
              rounded-xl
              p-3
              mb-4
              text-xs
            "
          >
            <i className="fas fa-check-circle mr-2"></i>

            {mensaje}
          </div>
        )}

        {/* ==================================================
            RESUMEN
        ================================================== */}

        <section
          className="mb-4 rounded-xl border bg-white px-4 pb-4 pt-3"
          style={{
            borderColor: '#B8C6D1',
            boxShadow: '0 6px 18px rgba(15, 23, 42, 0.10)',
          }}
        >
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xs font-black uppercase tracking-[0.06em]" style={{ color: '#3B617D' }}>
                Resumen de ingresos del día
              </h2>
              <p className="mt-0.5 text-[9px] text-gray-500">
                Distribución de los ingresos registrados en la jornada.
              </p>
            </div>
            <span className="text-[9px] font-semibold text-gray-500">
              {hoyColombia()}
            </span>
          </div>

          <div
          className="
            grid
            grid-cols-1
            sm:grid-cols-2
            xl:grid-cols-4
            gap-3
          "
        >
          <TarjetaResumen
            titulo="Ingresos"
            valor={
              formatearMoneda(
                resumenDia
                  ?.total_ingresos
              )
            }
            subtitulo={`${Number(
              resumenDia
                ?.cantidad_recibos ||
              0
            )} recibo(s)`}
            icono="fas fa-dollar-sign"
          />

          <TarjetaResumen
            titulo="Cursos"
            valor={
              formatearMoneda(
                resumenDia
                  ?.total_cursos
              )
            }
            icono="fas fa-car"
          />

          <TarjetaResumen
            titulo="Refuerzos"
            valor={
              formatearMoneda(
                resumenDia
                  ?.total_refuerzos
              )
            }
            icono="fas fa-road"
          />

          <TarjetaResumen
            titulo="Exámenes Médicos"
            valor={
              formatearMoneda(
                resumenDia
                  ?.total_examenes_medicos
              )
            }
            icono="fas fa-stethoscope"
          />
        </div>
        </section>

        {vistaIngresos==='DIA' && <IngresosDia nit={nit} onVolver={()=>setVistaIngresos('OBLIGACIONES')}/>}
        <div className={vistaIngresos==='DIA' ? 'hidden' : ''}>
       {/* ==================================================
            FILTROS
        ================================================== */}

        <div
          className="
            mb-3
            grid
            grid-cols-1
            sm:grid-cols-2
            lg:grid-cols-24
            gap-2
            items-center
          "
        >
            {/* ==============================================
                TIPO DE CONSULTA
            ============================================== */}

            <select
              value={
                tipoConsulta
              }
              onChange={
                e => {
                  const nuevoTipo =
                    e.target.value

                  setTipoConsulta(
                    nuevoTipo
                  )

                  setBusqueda('')
                  setCategoria('')
                  setConceptoFiltro('')

                  if (
                    nuevoTipo ===
                    'OBLIGACIONES'
                  ) {
                    setEstado('')
                  } else {
                    setEstado('')
                  }

                  if (
                    nuevoTipo !==
                    'OBLIGACIONES'
                  ) {
                    setTimeout(
                      () => {
                        cargarIngresosLibres()
                      },
                      0
                    )
                  }
                }
              }
              className="lg:col-span-5 
                border
                border-gray-300
                rounded-lg
                px-3
                py-2
                text-xs
                font-semibold
                bg-white
              "
            >
              <option value="OBLIGACIONES">
                Obligaciones de aprendices
              </option>

              <option value="REFUERZOS">
                Refuerzos prácticos
              </option>

              <option value="OTROS_INGRESOS">
                Otros ingresos
              </option>
            </select>

            {/* ==============================================
                BÚSQUEDA
            ============================================== */}

            <div className="relative lg:col-span-6">
              <i
                className="
                  fas
                  fa-search
                  absolute
                  left-3
                  top-1/2
                  -translate-y-1/2
                  text-gray-400
                "
              ></i>

              <input
                type="text"
                value={
                  busqueda
                }
                onChange={
                  e =>
                    setBusqueda(
                      e.target.value
                    )
                }
                placeholder={
                  tipoConsulta ===
                  'OBLIGACIONES'
                    ? 'Documento, nombre...'
                    : 'Cliente, documento...'
                }
                className="
                  w-full
                  border
                  border-gray-300
                  rounded-lg
                  pl-9
                  pr-3
                  py-2
                  text-xs
                "
              />
            </div>

            {/* ==============================================
                ESTADO
                SOLO OBLIGACIONES
            ============================================== */}

            {tipoConsulta ===
              'OBLIGACIONES' ? (
              <select
                value={
                  estado
                }
                onChange={
                  e =>
                    setEstado(
                      e.target.value
                    )
                }
                className="lg:col-span-3 
                  border
                  border-gray-300
                  rounded-lg
                  px-3
                  py-2
                  text-xs
                "
              >
                <option value="">
                  Todos los estados
                </option>

                {ESTADOS
                  .filter(
                    Boolean
                  )
                  .map(
                    item => (
                      <option
                        key={
                          item
                        }
                        value={
                          item
                        }
                      >
                        {item ===
                        'PAZ_Y_SALVO'
                          ? 'PAZ Y SALVO'
                          : item}
                      </option>
                    )
                  )}
              </select>
            ) : (
              <div
                className="
                  lg:col-span-3
                  border
                  border-gray-200
                  bg-gray-50
                  rounded-lg
                  px-3
                  py-2
                  text-[10px]
                  text-gray-500
                  flex
                  items-center
                "
              >
                <i className="fas fa-receipt mr-2 text-blue-600"></i>

                Recibos de otros ingresos
              </div>
            )}

            {/* ==============================================
                CATEGORÍA
            ============================================== */}

            <select
              value={
                categoria
              }
              onChange={
                e =>
                  setCategoria(
                    e.target.value
                  )
              }
              className="lg:col-span-4 
                border
                border-gray-300
                rounded-lg
                px-3
                py-2
                text-xs
              "
            >
              <option value="">
                Todas las categorías
              </option>

              {CATEGORIAS
                .filter(
                  Boolean
                )
                .map(
                  item => (
                    <option
                      key={
                        item
                      }
                      value={
                        item
                      }
                    >
                      {item}
                    </option>
                  )
                )}
            </select>

            {/* ==============================================
                CONCEPTO
            ============================================== */}

            <select
              value={
                conceptoFiltro
              }
              onChange={
                e =>
                  setConceptoFiltro(
                    e.target.value
                  )
              }
              className="lg:col-span-4 
                border
                border-gray-300
                rounded-lg
                px-3
                py-2
                text-xs
              "
            >
              <option value="">
                Todos los conceptos
              </option>

              {conceptosIngreso.map(
                item => (
                  <option
                    key={
                      item.id
                    }
                    value={
                      item.id
                    }
                  >
                    {item.nombre}
                  </option>
                )
              )}
            </select>

            <BotonActualizar
              type="button"
              onClick={async () => {
                await cargarTodo()

                if (tipoConsulta !== 'OBLIGACIONES') {
                  await cargarIngresosLibres()
                }
              }}
              disabled={cargando}
              className="w-full justify-center lg:col-span-2 !px-2"
            >
              <RefreshCw size={14} className={cargando ? 'animate-spin' : ''} />
              Actualizar
            </BotonActualizar>
        </div>
        {tipoConsulta==='OTROS_INGRESOS' && (
          <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-blue-950">Desde
                <input type="date" value={fechaOtrosDesde} onChange={e=>setFechaOtrosDesde(e.target.value)}
                  className="mt-1 block rounded-lg border border-blue-200 bg-white px-3 py-2"/>
              </label>
              <label className="text-xs font-semibold text-blue-950">Hasta
                <input type="date" min={fechaOtrosDesde||undefined} value={fechaOtrosHasta} onChange={e=>setFechaOtrosHasta(e.target.value)}
                  className="mt-1 block rounded-lg border border-blue-200 bg-white px-3 py-2"/>
              </label>
              <button type="button" onClick={()=>{setFechaOtrosDesde('');setFechaOtrosHasta('')}}
                className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-semibold text-blue-800">Todas las fechas</button>
            </div>
            <p className="mt-2 text-xs text-blue-950">Total de otros ingresos activos en el período: <strong>
              {Number(resumenOtros.total||0).toLocaleString('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0})}
            </strong> · {resumenOtros.cantidad||0} recibos activos.</p>
            {ingresosLibres.length>=200 && <p className="mt-1 text-[11px] text-amber-800">
              El resumen incluye todos los recibos del período; la tabla presenta hasta 200 registros. Seleccione un rango más corto para consultar los detalles restantes.
            </p>}
          </div>
        )}
        {/* ==================================================
    TABLA
================================================== */}

{tipoConsulta ===
  'OBLIGACIONES' ? (
  <MarcoTabla>
    <div
      className="
        px-4
        py-3
        flex
        justify-between
        items-center
        gap-3
      "
      style={{
        backgroundColor: ESTILO_SECCIONES.fondo,
        color: ESTILO_SECCIONES.texto,
      }}
    >
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Vistas de ingresos">
          <button type="button" role="tab" aria-selected={vistaIngresos==='OBLIGACIONES'}
            onClick={()=>setVistaIngresos('OBLIGACIONES')}
            className="rounded-md border border-white/50 bg-white px-3 py-2 text-[11px] font-black text-[#194567] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-sky-50 hover:shadow-md">
            <i className="fas fa-users mr-2"/>Obligaciones de aprendices
          </button>
          <button type="button" role="tab" aria-selected={false} onClick={()=>setVistaIngresos('DIA')}
            className="rounded-md border border-white/40 bg-transparent px-3 py-2 text-[11px] font-bold text-white transition-all hover:-translate-y-0.5 hover:bg-white/20 hover:shadow-md">
            <i className="fas fa-receipt mr-2"/>Ingresos del día
          </button>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-[10px] whitespace-nowrap" style={{ color: ESTILO_SECCIONES.subtitulo }}>
          {totalCuentas.toLocaleString('es-CO')} registros · Página {paginaCuentas} de {Math.max(1, Math.ceil(totalCuentas / porPaginaCuentas))}
        </span>
        <select aria-label="Registros por página" value={porPaginaCuentas}
          onChange={e=>{setPorPaginaCuentas(Number(e.target.value));setPaginaCuentas(1)}}
          className="rounded border border-white/40 bg-[#194567] px-2 py-1 text-[10px] text-white">
          <option value={25}>25</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
        <button type="button" disabled={paginaCuentas === 1}
          onClick={()=>setPaginaCuentas(p=>Math.max(1,p-1))}
          className="rounded border border-white/40 px-2 py-1 text-[10px] disabled:opacity-40 hover:bg-white/20">
          Anterior
        </button>
        <button type="button" disabled={!hayMasCuentas}
          onClick={()=>setPaginaCuentas(p=>p+1)}
          className="rounded border border-white/40 px-2 py-1 text-[10px] disabled:opacity-40 hover:bg-white/20">
          Siguiente
        </button>
        <BotonAgregar type="button" onClick={() => setDrawerOtrosIngresos(true)}
          className="!px-2.5 !py-1.5 !text-[10px]">
          <i className="fas fa-plus"></i>
          Otros Ingresos
        </BotonAgregar>
      </div>
    </div>

    <div className="w-full min-w-0">
      <table
        className="
          w-full
          table-fixed
          text-[9px]
          xl:text-[10px]
          border-collapse
        "
      >
        {/* Anchos de columna fijos: no cambian al filtrar por estado. */}
        <colgroup>
          <col style={{ width: '7%' }} />
          <col style={{ width: '18%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '12%' }} />
        </colgroup>
        <thead
          style={{
            backgroundColor: ESTILO_ENCABEZADO_TABLA.fondo,
            color: ESTILO_ENCABEZADO_TABLA.texto,
          }}
        >
          <tr>
            <th className="border px-1 py-2 text-center align-middle break-words">
              Matrícula
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Aprendiz
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Fecha matrícula
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Origen
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Categoría
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Concepto
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Valor
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Abonado
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Saldo
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Estado
            </th>

            <th className="border px-1 py-2 text-center align-middle break-words">
              Acción
            </th>
          </tr>
        </thead>

        <tbody>
          {cargando ? (
            <tr>
              <td
                colSpan="11"
                className="
                  p-10
                  text-center
                  text-gray-500
                "
              >
                <i className="fas fa-spinner fa-spin mr-2"></i>

                Consultando...
              </td>
            </tr>
          ) : cuentasFiltradas.length ===
            0 ? (
            <tr>
              <td
                colSpan="11"
                className="
                  p-10
                  text-center
                  text-gray-500
                "
              >
                <i
                  className="
                    fas
                    fa-inbox
                    block
                    text-3xl
                    text-gray-300
                    mb-2
                  "
                ></i>

                No hay obligaciones registradas.
              </td>
            </tr>
          ) : (
            cuentasFiltradas.map(
              cuenta => (
                <tr
                  key={
                    cuenta.id
                  }
                  className="
                    hover:bg-blue-50
                  "
                >
                  <td
                    className="
                      border
                      px-2 py-2
                      text-center
                      align-middle
                      font-semibold
                    "
                  >
                    {cuenta
                      .consecutivo_matricula ||
                      '-'}
                  </td>

                  <td className="border px-1 py-2 align-middle break-words">
                    <div
                      className="
                        font-bold
                        text-gray-800
                      "
                    >
                      {nombreCompletoCuenta(
                        cuenta
                      )}
                    </div>

                    <div
                      className="
                        text-[9px]
                        text-gray-500
                      "
                    >
                      {cuenta.documento}
                    </div>
                  </td>

                  <td
                    className="
                      border
                      px-2 py-2
                      text-center
                      whitespace-nowrap
                    "
                  >
                    {formatearFecha(
                      fechaMatriculaCuenta(
                        cuenta
                      )
                    )}
                  </td>

                  <td className="border px-2 py-2 align-middle break-words">
                    <div
                      className="
                        text-[10px]
                        font-bold
                        text-gray-800
                      "
                    >
                      {origenCuentaVisible(
                        cuenta,
                        empresaNombre
                      )}
                    </div>

                    <div
                      className="
                        text-[9px]
                        text-gray-500
                        mt-0.5
                      "
                    >
                      {esCuentaConvenio(
                        cuenta
                      )
                        ? 'CONVENIO'
                        : 'DIRECTO'}
                    </div>
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                      font-bold
                    "
                  >
                    {textoCategoriasCuenta(
                      cuenta
                    )}
                  </td>

                  <td className="border px-1 py-2 text-center align-middle break-words">
                    <div className="font-semibold">
                      {conceptoPrincipalCuenta(
                        cuenta
                      )}
                    </div>

                    <div
                      className="
                        text-[9px]
                        text-gray-500
                      "
                    >
                      {textoCategoriasCuenta(
                        cuenta
                      )}
                    </div>
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                      font-semibold
                    "
                  >
                    {formatearMoneda(
                      cuenta.valor_total
                    )}
                    {Number(cuenta.valor_total) === 0 && (
                      <div className="text-[9px] text-amber-700">Pendiente de liquidación</div>
                    )}
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                      font-semibold
                      text-blue-700
                    "
                  >
                    {formatearMoneda(
                      cuenta.total_abonado
                    )}
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                      font-black
                    "
                  >
                    {formatearMoneda(
                      cuenta.saldo
                    )}
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                    "
                  >
                    <BadgeEstado
                      estado={
                        cuenta.estado
                      }
                    />
                  </td>

                  <td
                    className="
                      border
                      p-2
                      text-center
                    "
                  >
                    <div className="flex justify-center flex-wrap gap-1">
                      {Number(cuenta.valor_total) === 0 &&
                        mayusculas(cuenta.estado) !== 'ANULADA' ? (
                        <BotonAgregar
                          type="button"
                          disabled={cargandoLiquidacion || procesando}
                          onClick={() => abrirLiquidacion(cuenta)}
                          className="!w-full !max-w-[125px] !px-1 !py-1 !text-[9px]"
                        >
                          <i className="fas fa-file-invoice-dollar"></i>
                          Definir valor del curso
                        </BotonAgregar>
                      ) : ['PENDIENTE', 'ABONADO'].includes(mayusculas(cuenta.estado)) && (
                        <BotonAgregar
                          type="button"
                          onClick={() => abrirRegistrarPago(cuenta)}
                          className="!w-full !max-w-[108px] !px-1 !py-1 !text-[9px]"
                        >
                          <i className="fas fa-dollar-sign"></i>
                          Registrar Pago
                        </BotonAgregar>
                      )}

                      {[
                        'ABONADO',
                        'PAZ_Y_SALVO',
                        'PAZ Y SALVO',
                      ].includes(
                        mayusculas(
                          cuenta.estado
                        )
                      ) && (
                        <BotonVerDetalle
                          onClick={() =>
                            abrirDetalleCuenta(
                              cuenta
                            )
                          }
                          disabled={
                            cargandoDetalle
                          }
                          className="!w-full !max-w-[108px] !px-1 !py-1 !text-[9px]"
                        >
                          <i className="fas fa-eye"></i>
                          Ver Detalle
                        </BotonVerDetalle>
                      )}
                    </div>
                  </td>
                </tr>
              )
            )
          )}
        </tbody>
      </table>
    </div>
  </MarcoTabla>
) : (
  <MarcoTabla>
    {/* ==============================================
        ENCABEZADO OTROS INGRESOS / REFUERZOS
    ============================================== */}

    <div
      className="
        px-4
        py-3
        flex
        justify-between
        items-center
        gap-3
      "
      style={{
        backgroundColor: ESTILO_SECCIONES.fondo,
        color: ESTILO_SECCIONES.texto,
      }}
    >
      <div>
        <h2
          className="
            text-xs
            font-bold
          "
        >
          <i className="fas fa-receipt mr-2"></i>

          {tipoConsulta==='REFUERZOS'?'Refuerzos Prácticos':'Otros Ingresos'}
        </h2>
        <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="Vistas de ingresos">
          <button type="button" role="tab" aria-selected={true} onClick={()=>setVistaIngresos('OBLIGACIONES')}
            className="rounded-md border border-white/50 bg-white px-3 py-2 text-[11px] font-black text-[#194567] transition-all hover:-translate-y-0.5 hover:bg-sky-50 hover:shadow-md">
            <i className="fas fa-users mr-2"/>Obligaciones de aprendices
          </button>
          <button type="button" role="tab" aria-selected={false} onClick={()=>setVistaIngresos('DIA')}
            className="rounded-md border border-white/40 px-3 py-2 text-[11px] font-bold text-white transition-all hover:-translate-y-0.5 hover:bg-white/20 hover:shadow-md">
            <i className="fas fa-receipt mr-2"/>Ingresos del día
          </button>
        </div>

        <p
          className="
            text-[9px]
            text-gray-300
            mt-0.5
          "
        >
          {tipoConsulta ===
          'REFUERZOS'
            ? 'Pagos de clases prácticas de refuerzo registrados en Caja.'
            : 'Ingresos registrados sin obligación financiera de matrícula.'}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[10px]" style={{ color: ESTILO_SECCIONES.subtitulo }}>
          {ingresosLibresFiltrados.length} registro(s)
        </span>
        <BotonAgregar
          type="button"
          onClick={() => setDrawerOtrosIngresos(true)}
        >
          <i className="fas fa-plus"></i>
          Otros Ingresos
        </BotonAgregar>
      </div>
    </div>

    {/* ==============================================
        TABLA OTROS INGRESOS / REFUERZOS
    ============================================== */}

    <div className="overflow-x-auto">
      <table
        className="
          w-full
          text-[11px]
          border-collapse
        "
      >
        <thead
          style={{
            backgroundColor: ESTILO_ENCABEZADO_TABLA.fondo,
            color: ESTILO_ENCABEZADO_TABLA.texto,
          }}
        >
          <tr>
            <th className="border p-2">
              Fecha
            </th>

            <th className="border p-2">
              Recibo
            </th>

            <th className="border p-2">
              Cliente
            </th>

            <th className="border p-2">
              Documento
            </th>

            <th className="border p-2">
              Celular
            </th>

            <th className="border p-2">
              Concepto
            </th>

            <th className="border p-2">
              Categoría
            </th>

            {tipoConsulta ===
              'REFUERZOS' && (
              <th className="border p-2">
                Clases
              </th>
            )}

            <th className="border p-2">
              Medio
            </th>

            <th className="border p-2">
              Valor
            </th>

            <th className="border p-2">
              Estado
            </th>
            <th className="border p-2">
              Acción
            </th>
          </tr>
        </thead>

        <tbody>
          {cargandoIngresosLibres ? (
            <tr>
              <td
                colSpan={
                  tipoConsulta ===
                  'REFUERZOS'
                    ? 12
                    : 11
                }
                className="
                  p-10
                  text-center
                  text-gray-500
                "
              >
                <i className="fas fa-spinner fa-spin mr-2"></i>

                Consultando ingresos...
              </td>
            </tr>
          ) : ingresosLibresFiltrados
              .length ===
            0 ? (
            <tr>
              <td
                colSpan={
                  tipoConsulta ===
                  'REFUERZOS'
                    ? 11
                    : 10
                }
                className="
                  p-10
                  text-center
                  text-gray-500
                "
              >
                <i
                  className="
                    fas
                    fa-receipt
                    block
                    text-3xl
                    text-gray-300
                    mb-2
                  "
                ></i>

                {tipoConsulta ===
                'REFUERZOS'
                  ? 'No hay refuerzos prácticos registrados.'
                  : 'No hay otros ingresos registrados.'}
              </td>
            </tr>
          ) : (
            ingresosLibresFiltrados.map(
              recibo => {
                const consecutivo = numeroReciboCaja(recibo)

                return (
                  <tr
                    key={
                      recibo.id
                    }
                    className="
                      hover:bg-blue-50
                    "
                  >
                    <td
                      className="
                        border
                        p-2
                        text-center
                        whitespace-nowrap
                      "
                    >
                      {formatearFecha(
                        recibo?.fecha
                      )}
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-center
                        font-black
                      "
                    >
                      {consecutivo}
                    </td>

                    <td className="border p-2">
                      <div
                        className="
                          font-bold
                          text-gray-800
                        "
                      >
                        {recibo
                          ?.nombre_cliente ||
                          recibo
                            ?.nombre_pagador ||
                          '-'}
                      </div>

                      {recibo
                        ?.correo_cliente && (
                        <div
                          className="
                            mt-0.5
                            text-[9px]
                            text-gray-500
                          "
                        >
                          {
                            recibo
                              .correo_cliente
                          }
                        </div>
                      )}
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-center
                      "
                    >
                      {recibo
                        ?.tipo_documento_cliente
                        ? `${recibo.tipo_documento_cliente} `
                        : ''}

                      {recibo
                        ?.documento_cliente ||
                        recibo
                          ?.documento ||
                        '-'}
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-center
                        whitespace-nowrap
                      "
                    >
                      {recibo
                        ?.celular_cliente ||
                        '-'}
                    </td>

                    <td className="border p-2">
                      <div
                        className="
                          font-semibold
                          text-gray-800
                        "
                      >
                        {recibo
                          ?.concepto
                          ?.nombre ||
                          recibo
                            ?.descripcion ||
                          '-'}
                      </div>
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-center
                        font-black
                        text-blue-700
                      "
                    >
                      {recibo
                        ?.categoria ||
                        '-'}
                    </td>

                    {tipoConsulta ===
                      'REFUERZOS' && (
                      <td
                        className="
                          border
                          p-2
                          text-center
                        "
                      >
                        <span
                          className="
                            inline-flex
                            min-w-8
                            justify-center
                            rounded-full
                            border
                            border-blue-200
                            bg-blue-50
                            px-2
                            py-1
                            font-black
                            text-blue-700
                          "
                        >
                          {Number(
                            recibo
                              ?.cantidad_clases_refuerzo ||
                            0
                          )}
                        </span>
                      </td>
                    )}

                    <td
                      className="
                        border
                        p-2
                        text-center
                      "
                    >
                      {nombreMedioPagoVisible(
                        recibo
                          ?.medio_pago
                          ?.nombre
                      ) ||
                        recibo
                          ?.medio_pago
                          ?.nombre ||
                        '-'}
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-right
                        font-black
                      "
                    >
                      {formatearMoneda(
                        recibo?.valor
                      )}
                    </td>

                    <td
                      className="
                        border
                        p-2
                        text-center
                      "
                    >
                      <span
                        className={`
                          inline-flex
                          rounded-full
                          border
                          px-2
                          py-1
                          text-[9px]
                          font-bold
                          ${
                            mayusculas(
                              recibo?.estado
                            ) ===
                            'ACTIVO'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }
                        `}
                      >
                        {mayusculas(
                          recibo?.estado
                        ) ||
                          '-'}
                      </span>
                    </td>
                    <td
                      className="
                        border
                        p-2
                        text-center
                      "
                    >
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            imprimirReciboOtrosIngresos(
                              {
                                tipo:
                                  'LIBRE',

                                recibo,

                                concepto:
                                  recibo?.concepto ||
                                  null,

                                medioPago:
                                  recibo?.medio_pago ||
                                  null,

                                cliente: {
                                  nombre:
                                    recibo?.nombre_cliente ||
                                    recibo?.nombre_pagador ||
                                    '',

                                  tipo_documento:
                                    recibo?.tipo_documento_cliente ||
                                    '',

                                  documento:
                                    recibo?.documento_cliente ||
                                    recibo?.documento ||
                                    '',

                                  celular:
                                    recibo?.celular_cliente ||
                                    '',
                                },

                                descripcion:
                                  recibo?.descripcion ||
                                  recibo?.concepto?.nombre ||
                                  '',

                                categoria:
                                  recibo?.categoria ||
                                  '',

                                cantidad_clases_refuerzo:
                                  Number(
                                    recibo
                                      ?.cantidad_clases_refuerzo ||
                                    0
                                  ),

                                valor:
                                  recibo?.valor ||
                                  0,

                                entidadFinanciera:
                                  recibo?.entidad_financiera ||
                                  '',

                                observaciones:
                                  recibo?.observaciones ||
                                  '',
                              },
                              {
                                empresaNombre,
                              }
                            )
                          } catch (
                            errorImpresion
                          ) {
                            console.error(
                              'Error imprimiendo recibo:',
                              errorImpresion
                            )

                            setError(
                              errorImpresion?.message ||
                              'No fue posible imprimir el recibo.'
                            )
                          }
                        }}
                        className="
                          bg-slate-700
                          hover:bg-slate-900
                          text-white
                          rounded-lg
                          px-3
                          py-1.5
                          text-[10px]
                          font-bold
                          whitespace-nowrap
                        "
                      >
                        <i className="fas fa-print mr-1"></i>

                        Imprimir
                      </button>
                    </td>
                                      </tr>
                                    )
                                  }
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      </MarcoTabla>
                    )}

        </div>

      {/* ====================================================
          DRAWER NUEVA OBLIGACIÓN
      ==================================================== */}

      {drawerConcepto && (
        <div
          className="
            fixed
            inset-0
            z-50
          "
        >
          <div
            className="
              absolute
              inset-0
              bg-black/40
            "
            onClick={() =>
              setDrawerConcepto(
                false
              )
            }
          ></div>

          <aside
            className="
              absolute
              right-0
              top-0
              h-full
              w-full
              sm:w-[560px]
              bg-white
              shadow-2xl
              overflow-y-auto
            "
          >
            <div
              className="
                sticky
                top-0
                z-20
                bg-white
                border-b
                border-gray-300
                p-4
                flex
                justify-between
                items-start
                gap-3
              "
            >
              <div>
                <h2
                  className="
                    text-lg
                    font-black
                    text-[var(--primary)]
                  "
                >
                  Nueva Obligación
                </h2>

                <p
                  className="
                    text-xs
                    text-gray-500
                    mt-0.5
                  "
                >
                  {nombreCompletoMatricula(
                    matriculaConcepto
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setDrawerConcepto(
                    false
                  )
                }
                className="
                  w-9
                  h-9
                  border
                  border-gray-300
                  rounded-lg
                  hover:bg-gray-100
                "
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-4 space-y-4">

              <div
                className="
                  border
                  border-gray-300
                  rounded-xl
                  overflow-hidden
                "
              >
                <div
                  className="
                    bg-slate-800
                    text-white
                    px-3
                    py-2
                    text-xs
                    font-bold
                  "
                >
                  Datos del Aprendiz
                </div>

                <div
                  className="
                    p-3
                    grid
                    grid-cols-2
                    gap-3
                    text-xs
                  "
                >
                  <Dato
                    label="Documento"
                    value={
                      matriculaConcepto
                        ?.documento
                    }
                  />

                  <Dato
                    label="Matrícula"
                    value={
                      matriculaConcepto
                        ?.consecutivo
                    }
                  />

                  <Dato
                    label="Categoría"
                    value={
                      matriculaConcepto
                        ?.categoria
                    }
                  />

                  <Dato
                    label="Convenio"
                    value={
                      matriculaConcepto
                        ?.convenio
                    }
                  />
                </div>
              </div>

              <div
                className="
                  border
                  border-gray-300
                  rounded-xl
                  overflow-hidden
                "
              >
                <div
                  className="
                    bg-slate-800
                    text-white
                    px-3
                    py-2
                    text-xs
                    font-bold
                  "
                >
                  Concepto
                </div>

                <div className="p-3 space-y-3">
                  <CampoSelect
                    label="Concepto"
                    value={
                      formConcepto
                        .concepto_id
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            concepto_id:
                              value,
                          })
                        )
                    }
                    options={
                      conceptosIngreso.map(
                        item => ({
                          value:
                            item.id,

                          label:
                            item.nombre,
                        })
                      )
                    }
                  />

                  <CampoInput
                    label="Valor acordado"
                    type="number"
                    value={
                      formConcepto
                        .valor_total
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            valor_total:
                              value,
                          })
                        )
                    }
                  />

                  <CampoSelect
                    label="Origen del pago"
                    value={
                      formConcepto
                        .origen_pago
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            origen_pago:
                              value,
                          })
                        )
                    }
                    options={
                      ORIGENES_PAGO.map(
                        item => ({
                          value:
                            item,

                          label:
                            item,
                        })
                      )
                    }
                  />

                  <CampoSelect
                    label="Convenio"
                    value={
                      formConcepto
                        .convenio_id
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            convenio_id:
                              value,
                          })
                        )
                    }
                    options={
                      convenios.map(
                        item => ({
                          value:
                            item.id,

                          label:
                            item.nombre,
                        })
                      )
                    }
                    permitirVacio
                  />

                  <CampoInput
                    label="Descripción"
                    value={
                      formConcepto
                        .descripcion
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            descripcion:
                              value,
                          })
                        )
                    }
                    placeholder="Ej. Bancolombia, Davivienda, Nequi..."
                  />

                  <CampoTextarea
                    label="Observaciones"
                    value={
                      formConcepto
                        .observaciones
                    }
                    onChange={
                      value =>
                        setFormConcepto(
                          actual => ({
                            ...actual,

                            observaciones:
                              value,
                          })
                        )
                    }
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={
                  crearObligacion
                }
                disabled={
                  procesando
                }
                className="
                  w-full
                  bg-[var(--primary)]
                  hover:bg-[var(--primary-dark)]
                  disabled:opacity-50
                  text-white
                  rounded-lg
                  py-3
                  text-xs
                  font-bold
                "
              >
                {procesando ? (
                  <>
                    <i className="fas fa-spinner fa-spin mr-2"></i>

                    Guardando...
                  </>
                ) : (
                  <>
                    <i className="fas fa-plus-circle mr-2"></i>

                    Crear Obligación
                  </>
                )}
              </button>

            </div>
          </aside>
        </div>
      )}


      {/* ====================================================
          DRAWER COMPACTO REGISTRAR PAGO
      ==================================================== */}

      {drawerPago && (
        <div
          className="
            fixed
            inset-0
            z-[70]
            bg-black/40
            flex
            items-center
            justify-center
            p-4
          "
          onMouseDown={cerrarDrawerPago}
        >
          <div
            className="
              w-full
              max-w-2xl
              max-h-[92vh]
              bg-white
              rounded-xl
              shadow-2xl
              overflow-y-auto
            "
            onMouseDown={
              e =>
                e.stopPropagation()
            }
          >
            <div
              className="
                px-4
                py-3
                flex
                justify-between
                items-center
                gap-3
              "
              style={{
                backgroundColor:
                  ESTILO_SECCIONES.fondo,
                color:
                  ESTILO_SECCIONES.texto,
                borderRadius:
                  ESTILO_SECCIONES.radioSuperior,
              }}
            >
              <div>
                <h2 className="text-sm font-black">
                  Registrar Pago
                </h2>

                <p
                  className="text-[10px] mt-0.5"
                  style={{
                    color:
                      ESTILO_SECCIONES.subtitulo,
                  }}
                >
                  {nombreCompletoCuenta(cuentaPago)}
                </p>
              </div>

              <button
                type="button"
                onClick={cerrarDrawerPago}
                className="
                  w-8
                  h-8
                  rounded-lg
                  hover:bg-white/15
                "
                aria-label="Cerrar"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-4 space-y-2.5">
              <div
                className="
                  px-3
                  py-2
                  text-[10px]
                  font-bold
                "
                style={{
                  backgroundColor:
                    ESTILO_SECCIONES_SECUNDARIAS.fondo,
                  color:
                    ESTILO_SECCIONES_SECUNDARIAS.texto,
                  borderRadius:
                    ESTILO_SECCIONES_SECUNDARIAS.radioSuperior,
                }}
              >
                <i className="fas fa-file-invoice-dollar mr-2"></i>
                Información de la obligación
              </div>

              <div className="border border-slate-300 rounded-lg px-3 py-2.5">
                <div
                  className="
                    grid
                    grid-cols-2
                    md:grid-cols-4
                    gap-x-4
                    gap-y-2
                  "
                >
                  <Dato
                    label="Matrícula"
                    value={cuentaPago?.consecutivo_matricula}
                  />

                  <Dato
                    label="Categoría"
                    value={textoCategoriasCuenta(
                      cuentaPago
                    )}
                  />

                  <Dato
                    label="Documento"
                    value={cuentaPago?.documento}
                  />

                  <Dato
                    label="Concepto"
                    value={conceptoPrincipalCuenta(
                      cuentaPago
                    )}
                  />

                  <Dato
                    label="Fecha matrícula"
                    value={formatearFecha(
                      fechaMatriculaCuenta(
                        cuentaPago
                      )
                    )}
                  />

                  <Dato
                    label={
                      esCuentaConvenio(
                        cuentaPago
                      )
                        ? 'Convenio'
                        : 'CEA'
                    }
                    value={origenCuentaVisible(
                      cuentaPago,
                      empresaNombre
                    )}
                  />

                  <Dato
                    label="Origen"
                    value={
                      esCuentaConvenio(
                        cuentaPago
                      )
                        ? 'CONVENIO'
                        : 'DIRECTO'
                    }
                  />
                </div>
              </div>


              <div>
                <div
                  className="
                    px-3
                    py-2
                    text-[10px]
                    font-bold
                  "
                  style={{
                    backgroundColor:
                      ESTILO_SECCIONES_SECUNDARIAS.fondo,
                    color:
                      ESTILO_SECCIONES_SECUNDARIAS.texto,
                    borderRadius:
                      ESTILO_SECCIONES_SECUNDARIAS.radioSuperior,
                  }}
                >
                  <i className="fas fa-list-ul mr-2"></i>
                  Desglose de la obligación
                </div>

                <MarcoTabla className="rounded-t-none">
                  <table className="w-full text-[10px] border-collapse">
                    <thead>
                      <tr>
                        <th className="px-3 py-2 text-left border border-slate-300">
                          Concepto
                        </th>
                        <th className="px-3 py-2 text-left border border-slate-300 w-32">
                          Categoría
                        </th>
                        <th className="px-3 py-2 text-right border border-slate-300 w-36">
                          Valor
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {(Array.isArray(
                        cuentaPago?.detalles
                      )
                        ? cuentaPago.detalles
                        : []
                      ).map(
                        detalle => (
                          <tr key={detalle.id}>
                            <td className="px-3 py-2 border border-slate-300 font-semibold">
                              {detalle?.concepto?.nombre ||
                                detalle?.descripcion ||
                                'CONCEPTO'}
                            </td>

                            <td className="px-3 py-2 border border-slate-300">
                              {(Array.isArray(
                                detalle?.categorias
                              )
                                ? detalle.categorias
                                : []
                              ).join(' / ') || '-'}
                            </td>

                            <td className="px-3 py-2 border border-slate-300 text-right font-bold whitespace-nowrap">
                              {formatearMoneda(
                                detalle?.valor
                              )}
                            </td>
                          </tr>
                        )
                      )}

                      <tr>
                        <td
                          colSpan={2}
                          className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                        >
                          Total obligación
                        </td>
                        <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                          {formatearMoneda(
                            cuentaPago?.valor_total
                          )}
                        </td>
                      </tr>

                      <tr>
                        <td
                          colSpan={2}
                          className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                        >
                          Abonado
                        </td>
                        <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                          {formatearMoneda(
                            cuentaPago?.total_abonado
                          )}
                        </td>
                      </tr>

                      <tr>
                        <td
                          colSpan={2}
                          className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                        >
                          Saldo
                        </td>
                        <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                          {formatearMoneda(
                            cuentaPago?.saldo
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </MarcoTabla>
              </div>

              <div>
                <div
                  className="
                    px-3
                    py-2
                    text-[10px]
                    font-bold
                  "
                  style={{
                    backgroundColor:
                      ESTILO_SECCIONES_SECUNDARIAS.fondo,
                    color:
                      ESTILO_SECCIONES_SECUNDARIAS.texto,
                    borderRadius:
                      ESTILO_SECCIONES_SECUNDARIAS.radioSuperior,
                  }}
                >
                  <i className="fas fa-money-check-dollar mr-2"></i>
                  Detalle del pago
                </div>

                <div
                  className="
                    border
                    border-t-0
                    border-slate-300
                    rounded-b-lg
                    p-3
                    space-y-2
                  "
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <CampoInput
                      label="Valor recibido"
                      prefijo="$"
                      value={
                        formPago.valor
                          ? Number(
                              String(formPago.valor).replace(/\D/g, '')
                            ).toLocaleString('es-CO')
                          : ''
                      }
                      onChange={(value) => {
                        const valorLimpio = String(value || '').replace(/\D/g, '')

                        setFormPago((actual) => ({
                          ...actual,
                          valor: valorLimpio,
                        }))
                      }}
                    />

                    <CampoSelect
                      label="Medio de pago"
                      value={formPago.medio_pago_id}
                      onChange={value =>
                        setFormPago(actual => ({
                          ...actual,
                          medio_pago_id: value,
                        }))
                      }
                      options={mediosPago
                        .map(item => ({
                          value: item.id,
                          label: nombreMedioPagoVisible(
                            item.nombre
                          ),
                        }))
                        .filter(item => item.label)}
                    />
                  </div>

                  <div className="mb-2">
                    <label className="block text-[11px] font-semibold mb-1">Fecha del pago</label>
                    <input type="date" min={ayerColombiaCaja()} max={hoyColombia()} className="w-full border border-slate-300 rounded-md px-3 py-2 text-xs"
                      value={formPago.fecha || ''}
                      onChange={e=>setFormPago(actual=>({...actual,fecha:e.target.value,motivo_registro_anterior:''}))}/>
                    {formPago.fecha===ayerColombiaCaja() && (
                      <div className="mt-2 space-y-1">
                        <label className="block text-[10px] font-semibold">Motivo del registro posterior *</label>
                        <textarea rows={2} value={formPago.motivo_registro_anterior||''}
                          onChange={e=>setFormPago(actual=>({...actual,motivo_registro_anterior:e.target.value}))}
                          placeholder="Indique por qué el pago recibido ayer se registra hoy."
                          className="w-full rounded-md border border-amber-300 bg-amber-50 p-2 text-xs"/>
                        <p className="text-[9px] text-amber-800">Solo se permite si el cierre de ayer está pendiente.</p>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <CampoSelect
                      label="Pagado por"
                      value={formPago.pagado_por}
                      onChange={value =>
                        setFormPago(actual => ({
                          ...actual,
                          pagado_por: value,
                        }))
                      }
                      options={
                        opcionesPagadoPor
                      }
                    />

                    <CampoSelect
                      label="Entidad financiera"
                      value={formPago.entidad_financiera}
                      onChange={value =>
                        setFormPago(actual => ({
                          ...actual,
                          entidad_financiera: value,
                        }))
                      }
                      options={ENTIDADES_FINANCIERAS_CAJA.map(nombre => ({ value: nombre, label: nombre }))}
                      permitirVacio
                    />
                  </div>

                  <CampoTextarea
                    label="Observaciones"
                    value={formPago.observaciones}
                    onChange={value =>
                      setFormPago(actual => ({
                        ...actual,
                        observaciones: value,
                      }))
                    }
                  />
                </div>
              </div>

              {error && (
                <div
                  className="
                    border
                    border-red-200
                    bg-red-50
                    text-red-700
                    rounded-lg
                    px-3
                    py-2
                    text-[10px]
                    font-semibold
                  "
                >
                  <i className="fas fa-exclamation-circle mr-2"></i>
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <BotonCancelar
                  type="button"
                  onClick={cerrarDrawerPago}
                  disabled={procesando}
                >
                  <i className="fas fa-times" aria-hidden="true"></i>
                  Cancelar
                </BotonCancelar>

                <BotonGuardar
                  type="button"
                  onClick={registrarPago}
                  disabled={procesando}
                >
                  <i className="fas fa-dollar-sign"></i>
                  {procesando
                    ? 'Registrando...'
                    : 'Registrar Pago'}
                </BotonGuardar>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>
      {modalCorreccionConjunta && detalleFinanciero?.cuenta && reciboCorreccionConjunta && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
          <section role="dialog" aria-modal="true" aria-label="Corrección conjunta de obligación y recibo"
            className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 bg-[#246185] px-4 py-3 text-white">
              <div>
                <p className="text-[10px] font-semibold text-sky-100">CAJA · OPERACIÓN AUDITADA</p>
                <h2 className="text-sm font-bold sm:text-base">Corregir obligación y recibo {numeroReciboCaja(reciboCorreccionConjunta)}</h2>
              </div>
              <button type="button" disabled={procesando} onClick={cerrarCorreccionConjunta}
                aria-label="Cerrar corrección" className="rounded-lg border border-white/40 px-3 py-2 text-sm">×</button>
            </div>
            <div className="space-y-3 overflow-y-auto p-4 text-sm">
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                Solo para un recibo activo totalmente aplicado a varios conceptos y caja sin cierre confirmado.
                Se conservan matrícula, fecha, consecutivo y medio de pago. El dinero realmente recibido
                debe corresponder a la suma de los valores corregidos.
              </p>
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div><span className="text-slate-500">Total registrado</span><p className="font-bold">{formatearMoneda(reciboCorreccionConjunta.valor)}</p></div>
                <div><span className="text-slate-500">Total corregido</span><p className="font-bold text-emerald-800">{formatearMoneda(totalCorreccionConjunta)}</p></div>
              </div>
              {componentesCuentaDetalle.map(d => (
                <label key={d.id} className="block space-y-1 text-xs font-semibold">
                  <span>{d.concepto?.nombre || d.descripcion || 'Concepto'} · {(d.categorias || []).join(' / ')} *</span>
                  <input type="number" min="0" step="0.01" required
                    value={valoresCorreccionConjunta[String(d.id)] ?? ''}
                    onChange={e => setValoresCorreccionConjunta(prev => ({...prev,[String(d.id)]: e.target.value}))}
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"/>
                  <span className="block font-normal text-slate-500">Registrado: {formatearMoneda(d.valor)}</span>
                </label>
              ))}
              <label className="block text-xs font-semibold">
                Motivo de corrección * (mínimo 8 caracteres)
                <textarea rows={3} maxLength={500} value={motivoCorreccionConjunta}
                  onChange={e => setMotivoCorreccionConjunta(e.target.value)}
                  placeholder="Explique el error y confirme el valor efectivamente recibido."
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"/>
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-slate-300 p-3 text-xs font-semibold">
                <input type="checkbox" checked={confirmacionCorreccionConjunta}
                  onChange={e => setConfirmacionCorreccionConjunta(e.target.checked)}
                  className="mt-0.5 h-4 w-4"/>
                Confirmo que el valor realmente recibido es {formatearMoneda(totalCorreccionConjunta)} y que
                esta corrección corresponde a un error de registro, no a una devolución.
              </label>
              {!valoresCorreccionValidos && (
                <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800" role="status">
                  Diligencie todos los conceptos con valores válidos. El total debe ser mayor que cero.
                </p>
              )}
              {errorCorreccionConjunta && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-semibold text-red-800">{errorCorreccionConjunta}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 p-3">
              <button type="button" disabled={procesando} onClick={cerrarCorreccionConjunta}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs">Cancelar</button>
              <button type="button" onClick={guardarCorreccionConjunta}
                disabled={procesando || !valoresCorreccionValidos ||
                  motivoCorreccionConjunta.trim().length < 8 || !confirmacionCorreccionConjunta}
                className="rounded-lg bg-[#246185] px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">
                {procesando ? 'Guardando...' : 'Guardar corrección conjunta'}
              </button>
            </div>
          </section>
        </div>
      )}
      {modalCorregirObligacion&&detalleFinanciero?.cuenta&&(
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 p-4">
          <section role="dialog" aria-modal="true" aria-label="Editar valores de obligación"
            className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
            <div className="flex justify-between bg-[#246185] p-4 text-white">
              <h2 className="text-sm font-black">Editar valores de obligación</h2>
              <button type="button" disabled={procesando} onClick={()=>setModalCorregirObligacion(false)} aria-label="Cerrar">×</button>
            </div>
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-4">
              <p className="text-xs text-slate-600">Se conserva la matrícula y el histórico de pagos. Los valores no pueden ser inferiores a los abonos aplicados.</p>
              {(detalleFinanciero.cuenta.detalles||detalleFinanciero.detalles||[]).map(d=><label key={d.id}
                className="block text-xs font-semibold text-slate-700">
                {d.concepto?.nombre||d.descripcion||'Concepto'} · {(d.categorias||[]).join('/')}
                <input type="number" min="0" step="0.01" required
                  value={valoresCorregirObligacion[String(d.id)]??''}
                  onChange={e=>setValoresCorregirObligacion(x=>({...x,[String(d.id)]:e.target.value}))}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/>
              </label>)}
              {errorCorregirObligacion&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{errorCorregirObligacion}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 p-3">
              <button type="button" disabled={procesando} onClick={()=>setModalCorregirObligacion(false)}
                className="rounded-lg border px-4 py-2 text-xs">Cancelar</button>
              <button type="button" disabled={procesando} onClick={guardarCorreccionObligacion}
                className="rounded-lg bg-[#246185] px-4 py-2 text-xs font-bold text-white">Guardar valores</button>
            </div>
          </section>
        </div>
      )}

      {/* Anulación de recibo: conserva el consecutivo y exige motivo. */}
      {reciboParaAnular && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/60 p-4"
          role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget) cerrarAnulacionRecibo()}}>
          <section role="dialog" aria-modal="true" aria-labelledby="titulo-anular-recibo"
            className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl"
            onMouseDown={e=>e.stopPropagation()}>
            <div className="flex items-center justify-between bg-red-800 px-4 py-3 text-white">
              <h2 id="titulo-anular-recibo" className="text-sm font-bold">
                Anular recibo {numeroReciboCaja(reciboParaAnular)}
              </h2>
              <button type="button" onClick={cerrarAnulacionRecibo} disabled={procesando}
                aria-label="Cerrar anulación" className="rounded px-2 py-1 hover:bg-white/10">×</button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="font-semibold">Valor registrado: {formatearMoneda(reciboParaAnular.valor)}</p>
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                Confirme que este dinero no fue recibido. La anulación conservará el número del recibo
                y su historial, pero lo descontará de caja y del abono a la obligación.
                No se puede deshacer desde esta pantalla.
              </p>
              <label className="block font-bold text-slate-700">
                Motivo de anulación *
                <textarea rows={3} maxLength={2000} disabled={procesando}
                  value={motivoAnulacionRecibo}
                  onChange={e=>setMotivoAnulacionRecibo(e.target.value)}
                  placeholder="Ej.: Transferencia bancaria no realizada; fondos insuficientes."
                  className="mt-1 w-full resize-y rounded-lg border border-slate-300 p-2.5 font-normal"/>
              </label>
              {errorAnulacionRecibo && <p role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{errorAnulacionRecibo}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t bg-slate-50 p-3">
              <button type="button" onClick={cerrarAnulacionRecibo} disabled={procesando}
                className="rounded border px-4 py-2 text-xs">Volver</button>
              <button type="button" onClick={confirmarAnulacionRecibo}
                disabled={procesando||motivoAnulacionRecibo.trim().length<8}
                className="rounded bg-red-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                {procesando?'Anulando...':'Confirmar anulación'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Corrección de recibos: modal independiente para todos los pagos activos. */}
      {reciboHistoricoEditando && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-3 sm:p-5"
          role="presentation"
          onMouseDown={e => { if (e.target === e.currentTarget) cerrarModalCorreccion() }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-correccion-recibo"
            className="flex w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            style={{ maxHeight: '90vh' }}
            onMouseDown={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 bg-[#246185] px-4 py-3 text-white">
              <div>
                <h2 id="titulo-correccion-recibo" className="text-base font-bold">
                  Corregir recibo {numeroReciboCaja(reciboHistoricoEditando)}
                </h2>
                <p className="mt-0.5 text-[11px] text-sky-100">
                  {mayusculas(reciboHistoricoEditando.recibido_por) === 'MIGRACION'
                    ? 'Rectificación del historial migrado'
                    : 'Corrección del pago realizado'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar corrección"
                disabled={procesando}
                onClick={cerrarModalCorreccion}
                className="rounded-lg border border-white/40 px-2.5 py-1.5 hover:bg-white/10 disabled:opacity-50"
              >
                <i className="fas fa-times" />
              </button>
            </div>
            <div className="space-y-4 overflow-y-auto p-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Aprendiz</p>
                  <p className="font-semibold text-slate-800">{nombreCompletoCuenta(detalleFinanciero?.cuenta)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Valor del recibo</p>
                  <p className="font-bold text-slate-800">{formatearMoneda(reciboHistoricoEditando.valor)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Fecha registrada</p>
                  <p className="font-semibold">{formatearFecha(reciboHistoricoEditando.fecha)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500">Medio registrado</p>
                  <p className="font-semibold">
                    {nombreMedioPagoVisible(reciboHistoricoEditando?.medio_pago?.nombre) ||
                      reciboHistoricoEditando?.medio_pago?.nombre || 'Sin identificar'}
                  </p>
                </div>
              </div>

              {mayusculas(reciboHistoricoEditando.recibido_por) === 'MIGRACION' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block font-medium text-slate-700">
                    Fecha histórica verificada
                    <input type="date" value={correccionHistorica.fecha} disabled={procesando}
                      onChange={e => setCorreccionHistorica(a => ({...a,fecha:e.target.value}))}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/>
                  </label>
                  <label className="block font-medium text-slate-700">
                    Referencia histórica
                    <input value={correccionHistorica.referencia_pago} disabled={procesando}
                      onChange={e => setCorreccionHistorica(a => ({...a,referencia_pago:e.target.value}))}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/>
                  </label>
                </div>
              )}
              {mayusculas(reciboHistoricoEditando.recibido_por)!=='MIGRACION' && (
                <label className="block font-semibold text-slate-700">Valor del recibo *
                  <input type="number" required min="0.01" step="0.01"
                    value={correccionHistorica.valor} disabled={procesando}
                    onChange={e=>setCorreccionHistorica(a=>({...a,valor:e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"/>
                  <span className="mt-1 block text-[10px] font-normal text-slate-500">
                    Los pagos con varios conceptos o aplicaciones históricas incompletas requieren validar primero su distribución.
                  </span>
                </label>
              )}
              <label className="block font-semibold text-slate-700">
                Medio de pago correcto *
                <select value={correccionHistorica.medio_pago_id} disabled={procesando}
                  onChange={e => setCorreccionHistorica(a => ({...a,medio_pago_id:e.target.value}))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5">
                  <option value="">Seleccione el medio de pago</option>
                  {mediosPago.map(m => (
                    <option key={m.id} value={m.id}>{m.nombre}</option>
                  ))}
                </select>
              </label>
              <label className="block font-semibold text-slate-700">
                Justificación de la corrección *
                <textarea rows={3} maxLength={2000} value={correccionHistorica.motivo}
                  disabled={procesando}
                  onChange={e => setCorreccionHistorica(a => ({...a,motivo:e.target.value}))}
                  placeholder="Ej.: Se registró efectivo, pero el soporte bancario confirma pago con tarjeta débito."
                  className="mt-1 w-full resize-y rounded-lg border border-slate-300 p-2.5"/>
                <span className="mt-1 block text-[10px] font-normal text-slate-500">
                  Mínimo 8 caracteres. El cambio quedará registrado en auditoría.
                </span>
              </label>
              {errorCorreccionRecibo && (
                <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  {errorCorreccionRecibo}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 p-3">
              <button type="button" disabled={procesando} onClick={cerrarModalCorreccion}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" disabled={procesando || !correccionHistorica.medio_pago_id ||
                  !Number.isFinite(Number(correccionHistorica.valor)) || Number(correccionHistorica.valor)<=0 ||
                  correccionHistorica.motivo.trim().length < 8}
                onClick={guardarCorreccionHistorica}
                className="rounded-lg bg-[#246185] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                {procesando ? 'Guardando...' : 'Guardar corrección'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ====================================================
          DRAWER DETALLE FINANCIERO
      ==================================================== */}

      {drawerDetalle && detalleFinanciero && (
        <div
          className="
            fixed
            inset-0
            z-[70]
            bg-black/40
            flex
            items-center
            justify-center
            p-4
          "
          onMouseDown={cerrarDrawerDetalle}
        >
          <div
            className="
              w-full
              max-w-3xl
              max-h-[92vh]
              bg-white
              rounded-xl
              shadow-2xl
              overflow-y-auto
            "
            onMouseDown={
              e =>
                e.stopPropagation()
            }
          >
            <div
              className="
                sticky
                top-0
                z-20
                px-4
                py-3
                flex
                justify-between
                items-center
                gap-3
              "
              style={{
                backgroundColor:
                  ESTILO_SECCIONES.fondo,
                color:
                  ESTILO_SECCIONES.texto,
                borderRadius:
                  ESTILO_SECCIONES.radioSuperior,
              }}
            >
              <div>
                <h2 className="text-sm font-black">
                  Detalle Financiero
                </h2>

                <p
                  className="text-[10px] mt-0.5"
                  style={{
                    color:
                      ESTILO_SECCIONES.subtitulo,
                  }}
                >
                  {nombreCompletoCuenta(
                    detalleFinanciero?.cuenta
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={cerrarDrawerDetalle}
                className="w-8 h-8 rounded-lg hover:bg-white/15"
                aria-label="Cerrar"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div
                className="
                  border
                  border-slate-300
                  rounded-lg
                  px-3
                  py-2.5
                "
              >
                <div
                  className="
                    grid
                    grid-cols-2
                    md:grid-cols-4
                    gap-x-4
                    gap-y-2
                  "
                >
                  <Dato
                    label="Matrícula"
                    value={
                      detalleFinanciero
                        ?.cuenta
                        ?.consecutivo_matricula
                    }
                  />

                  <Dato
                    label="Documento"
                    value={
                      detalleFinanciero
                        ?.cuenta
                        ?.documento
                    }
                  />

                  <Dato
                    label="Categoría"
                    value={textoCategoriasCuenta(
                      detalleFinanciero?.cuenta
                    )}
                  />

                  <div>
                    <div className="text-[9px] uppercase tracking-wide text-gray-500">
                      Estado
                    </div>
                    <div className="mt-1">
                      <BadgeEstado
                        estado={
                          detalleFinanciero
                            ?.cuenta
                            ?.estado
                        }
                      />
                    </div>
                  </div>

                  <Dato
                    label="Fecha matrícula"
                    value={formatearFecha(
                      fechaMatriculaCuenta(
                        detalleFinanciero?.cuenta
                      )
                    )}
                  />

                  <Dato
                    label={
                      esCuentaConvenio(
                        detalleFinanciero?.cuenta
                      )
                        ? 'Convenio'
                        : 'CEA'
                    }
                    value={origenCuentaVisible(
                      detalleFinanciero?.cuenta,
                      empresaNombre
                    )}
                  />
                </div>
              </div>

              <div>
                <div
                  className="
                    px-3
                    py-2
                    text-[10px]
                    font-bold
                  "
                  style={{
                    backgroundColor:
                      ESTILO_SECCIONES_SECUNDARIAS.fondo,
                    color:
                      ESTILO_SECCIONES_SECUNDARIAS.texto,
                    borderRadius:
                      ESTILO_SECCIONES_SECUNDARIAS.radioSuperior,
                  }}
                >
                  <i className="fas fa-list-ul mr-2"></i>
                  Desglose de la obligación
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-x border-slate-200 bg-slate-50 p-2">
                  {admiteCorreccionConjunta && (
                    <button type="button" onClick={abrirCorreccionConjunta} disabled={procesando}
                      className="rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
                      <i className="fas fa-file-invoice-dollar mr-1"/>Corregir obligación y recibo
                    </button>
                  )}
                  <button type="button" onClick={abrirCorreccionObligacion} disabled={procesando}
                    className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-[10px] font-bold text-sky-800 hover:bg-sky-50">
                    <i className="fas fa-pen mr-1"/>Editar valores de obligación
                  </button>
                </div>

                {Array.isArray(
                  detalleFinanciero
                    ?.cuenta
                    ?.detalles
                ) &&
                detalleFinanciero
                  .cuenta
                  .detalles
                  .length > 0 ? (
                  <MarcoTabla className="rounded-t-none">
                    <table className="w-full text-[10px] border-collapse">
                      <thead>
                        <tr>
                          <th className="px-3 py-2 text-left border border-slate-300">
                            Concepto
                          </th>
                          <th className="px-3 py-2 text-left border border-slate-300 w-32">
                            Categoría
                          </th>
                          <th className="px-3 py-2 text-right border border-slate-300 w-36">
                            Valor
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {detalleFinanciero
                          .cuenta
                          .detalles
                          .map(
                            detalle => (
                              <tr key={detalle.id}>
                                <td className="px-3 py-2 border border-slate-300 font-semibold">
                                  {detalle?.concepto?.nombre ||
                                    detalle?.descripcion ||
                                    'CONCEPTO'}
                                </td>
                                <td className="px-3 py-2 border border-slate-300">
                                  {(Array.isArray(
                                    detalle?.categorias
                                  )
                                    ? detalle.categorias
                                    : []
                                  ).join(' / ') || '-'}
                                </td>
                                <td className="px-3 py-2 border border-slate-300 text-right font-bold whitespace-nowrap">
                                  {formatearMoneda(
                                    detalle?.valor
                                  )}
                                </td>
                              </tr>
                            )
                          )}

                        <tr>
                          <td
                            colSpan={2}
                            className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                          >
                            Total obligación
                          </td>
                          <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                            {formatearMoneda(
                              detalleFinanciero
                                ?.cuenta
                                ?.valor_total
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td
                            colSpan={2}
                            className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                          >
                            Abonado
                          </td>
                          <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                            {formatearMoneda(
                              detalleFinanciero
                                ?.cuenta
                                ?.total_abonado
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td
                            colSpan={2}
                            className="px-3 py-1.5 border border-slate-300 text-right font-bold"
                          >
                            Saldo
                          </td>
                          <td className="px-3 py-1.5 border border-slate-300 text-right font-black whitespace-nowrap">
                            {formatearMoneda(
                              detalleFinanciero
                                ?.cuenta
                                ?.saldo
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </MarcoTabla>
                ) : (
                  <div className="border border-slate-300 rounded-b-lg p-3 bg-amber-50 text-amber-800 text-[10px]">
                    <i className="fas fa-exclamation-triangle mr-2"></i>
                    Registro histórico sin desglose financiero. Puede consultar
                    sus pagos existentes, pero no registrar nuevos abonos.
                  </div>
                )}
              </div>

              <div>
                <div
                  className="
                    px-3
                    py-2
                    flex
                    justify-between
                    items-center
                    gap-3
                    text-[10px]
                    font-bold
                  "
                  style={{
                    backgroundColor:
                      ESTILO_SECCIONES_SECUNDARIAS.fondo,
                    color:
                      ESTILO_SECCIONES_SECUNDARIAS.texto,
                    borderRadius:
                      ESTILO_SECCIONES_SECUNDARIAS.radioSuperior,
                  }}
                >
                  <span>
                    <i className="fas fa-receipt mr-2"></i>
                    Historial de pagos
                  </span>

                  <span className="text-[9px] font-semibold">
                    {Array.isArray(
                      detalleFinanciero?.recibos
                    )
                      ? detalleFinanciero.recibos.length
                      : 0}{' '}
                    registro(s)
                  </span>
                </div>

                {!Array.isArray(
                  detalleFinanciero?.recibos
                ) ||
                detalleFinanciero
                  .recibos
                  .length === 0 ? (
                  <div className="border border-slate-300 rounded-b-lg p-4 text-center text-[10px] text-gray-500">
                    No hay pagos registrados para esta obligación.
                  </div>
                ) : (
                  <MarcoTabla className="rounded-t-none">
                    <div className="overflow-x-auto">
                      <table className="w-full text-[10px] border-collapse">
                        <thead>
                          <tr>
                            <th className="px-3 py-2 text-left border border-slate-300">
                              N.º recibo
                            </th>
                            <th className="px-3 py-2 text-left border border-slate-300">
                              Fecha
                            </th>
                            <th className="px-3 py-2 text-left border border-slate-300">
                              Medio de pago
                            </th>
                            <th className="px-3 py-2 text-center border border-slate-300">
                              Estado
                            </th>
                            <th className="px-3 py-2 text-right border border-slate-300">
                              Valor pagado
                            </th>
                            <th className="px-3 py-2 text-center border border-slate-300">
                              Acción
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {detalleFinanciero
                            .recibos
                            .map(
                              recibo => (
                                <tr key={recibo.id}>
                                  <td className="px-3 py-2 border border-slate-300 font-bold whitespace-nowrap">
                                    {numeroReciboCaja(recibo)}
                                  </td>

                                  <td className="px-3 py-2 border border-slate-300 whitespace-nowrap">
                                    {formatearFecha(
                                      recibo.fecha
                                    )}
                                  </td>

                                  <td className="px-3 py-2 border border-slate-300">
                                    {nombreMedioPagoVisible(
                                      recibo
                                        ?.medio_pago
                                        ?.nombre
                                    ) ||
                                      recibo
                                        ?.medio_pago
                                        ?.nombre ||
                                      '-'}
                                  </td>

                                  <td className="px-3 py-2 border border-slate-300 text-center font-bold">
                                    {mayusculas(
                                      recibo.estado
                                    )}
                                  </td>

                                  <td className="px-3 py-2 border border-slate-300 text-right font-black whitespace-nowrap">
                                    {formatearMoneda(
                                      recibo.valor
                                    )}
                                  </td>

                                  <td className="px-3 py-2 border border-slate-300 text-center">
                                    {mayusculas(recibo.estado) === 'ACTIVO' && (
                                      <button type="button" disabled={procesando}
                                        onClick={() => abrirModalCorreccion(recibo)}
                                        className="mr-2 rounded border border-amber-500 px-2 py-1 text-[9px]"
                                      >Corregir</button>
                                    )}
                                    {mayusculas(recibo.estado)==='ACTIVO' && (
                                      <button type="button" disabled={procesando}
                                        onClick={()=>abrirAnulacionRecibo(recibo)}
                                        className="mr-2 rounded border border-red-500 px-2 py-1 text-[9px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                                      >Anular</button>
                                    )}
                                    {mayusculas(recibo.estado)==='ACTIVO' ? (
                                      <BotonImprimir
                                        type="button"
                                        onClick={()=>imprimirRecibo(recibo,detalleFinanciero)}
                                        className="!px-2 !py-1 !text-[9px]">
                                        <i className="fas fa-print"></i> Imprimir
                                      </BotonImprimir>
                                    ) : (
                                      <span title={recibo.motivo_anulacion||'Recibo anulado'}
                                        className="text-[9px] font-bold text-red-700">Anulado</span>
                                    )}
                                  </td>
                                </tr>
                              )
                            )}
                        </tbody>
                      </table>
                    </div>
                  </MarcoTabla>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

            {/* ====================================================
          DRAWER OTROS INGRESOS
      ==================================================== */}

      {/* Liquidación inicial: modal independiente del registro de pagos. */}
      {modalLiquidacion && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4"
          role="dialog" aria-modal="true" aria-label="Definir valor del curso">
          <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#246185] px-4 py-3 text-white">
              <h2 className="text-sm font-bold">
                <i className="fas fa-file-invoice-dollar mr-2"></i>
                Definir valor del curso
              </h2>
              <button type="button" aria-label="Cerrar" disabled={procesando}
                onClick={() => { setModalLiquidacion(null); setError('') }}
                className="rounded border border-white/40 px-2 py-1 disabled:opacity-50">
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs">
              <p className="font-semibold text-slate-800">
                Matrícula {modalLiquidacion.consecutivo_matricula || '-'} ·
                {' '}{textoCategoriasCuenta(modalLiquidacion)}
              </p>
              <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div><strong>Aprendiz:</strong> {nombreCompletoCuenta(modalLiquidacion)}</div>
                <div><strong>Documento:</strong> {modalLiquidacion.aprendiz?.tipo_doc || '—'} {modalLiquidacion.aprendiz?.documento || modalLiquidacion.documento || '—'}</div>
              </div>
              {(modalLiquidacion.detalles || []).map(detalle => (
                <label key={detalle.id} className="block font-semibold text-slate-700">
                  Valor del curso · {(detalle.categorias || []).join(' / ')} *
                  <input type="text" inputMode="numeric"
                    value={visualizarPesosCampo(valoresLiquidacion[detalle.id])}
                    onChange={e => setValoresLiquidacion(prev => ({ ...prev, [detalle.id]: leerPesosCampo(e.target.value) }))}
                    placeholder="$ 0" disabled={procesando}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
                </label>
              ))}
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={incluirExamenLiquidacion}
                  onChange={e => { setIncluirExamenLiquidacion(e.target.checked); if (!e.target.checked) setValorExamenLiquidacion('') }}
                  disabled={procesando}/>
                Incluir examen médico en la obligación
              </label>
              {incluirExamenLiquidacion && (
                <label className="block font-semibold text-slate-700">
                  Valor del examen médico *
                  <input type="text" inputMode="numeric"
                    value={visualizarPesosCampo(valorExamenLiquidacion)} disabled={procesando}
                    onChange={e => setValorExamenLiquidacion(leerPesosCampo(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
                </label>
              )}
              <label className="block font-semibold text-slate-700">
                Observaciones (opcional)
                <textarea rows={2} maxLength={2000}
                  value={motivoLiquidacion}
                  onChange={e => setMotivoLiquidacion(e.target.value)}
                  placeholder="Observaciones sobre el precio, descuentos o examen médico (opcional)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  disabled={procesando}/>
              </label>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3 font-semibold">
                <span>Total de la obligación</span>
                <span>{formatearMoneda(Object.values(valoresLiquidacion).reduce((t,v) => t+(Number(v)||0),0) + (incluirExamenLiquidacion ? Number(valorExamenLiquidacion||0) : 0))}</span>
              </div>
              {error && (
                <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-xs text-red-800">{error}</p>
              )}
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <BotonCancelar type="button" disabled={procesando}
                  onClick={() => { setModalLiquidacion(null); setError('') }}>
                  Cancelar
                </BotonCancelar>
                <BotonGuardar type="button" disabled={procesando ||
                  (modalLiquidacion.detalles || []).some(d => !(Number(valoresLiquidacion[d.id]) > 0)) ||
                  (incluirExamenLiquidacion && !(Number(valorExamenLiquidacion) > 0))}
                  onClick={guardarLiquidacion}>
                  {procesando ? 'Guardando...' : 'Guardar valor del curso'}
                </BotonGuardar>
              </div>
            </div>
          </div>
        </div>
      )}

      <OtrosIngresosDrawer
        abierto={
          drawerOtrosIngresos
        }

        onCerrar={() =>
          setDrawerOtrosIngresos(
            false
          )
        }

        empresaNombre={
          empresaNombre
        }

        empresaDatos={
          empresaDatos
        }

        usuarioOperacion={
          usuarioOperacion
        }

        conceptos={
          conceptos
        }

        mediosPago={
          mediosPago
        }

        postCaja={
          postCaja
        }

        construirUrl={
          construirUrl
        }

        onActualizado={
          async () => {
            await Promise.all([
              cargarParametros(),
              cargarCuentas(),
              cargarResumen(),

              tipoConsulta !==
                'OBLIGACIONES'
                ? cargarIngresosLibres()
                : Promise.resolve(),
            ])
          }
        }
      />

    </div>
    </div>
  )
}

// =========================================================
// RESUMEN PAGO
// =========================================================

function ResumenPago({ label, value }) {
  return (
    <div className="border border-gray-200 bg-gray-50 rounded-lg p-2 text-center">
      <div className="text-[8px] uppercase font-bold text-gray-500">
        {label}
      </div>

      <div className="text-[11px] font-black text-gray-900 mt-1">
        {value}
      </div>
    </div>
  )
}

// =========================================================
// DATO
// =========================================================

function Dato({
  label,
  value,
}) {
  return (
    <div>
      <div
        className="
          text-[9px]
          uppercase
          tracking-wide
          text-gray-500
        "
      >
        {label}
      </div>

      <div
        className="
          text-xs
          font-semibold
          text-gray-800
          mt-0.5
        "
      >
        {texto(
          value
        ) ||
          '-'}
      </div>
    </div>
  )
}

// =========================================================
// INPUT
// =========================================================

function CampoInput({
  label,
  value,
  onChange,
  type = 'text',
  placeholder = '',
  prefijo = '',
}) {
  return (
    <div>
      <label
        className="
          block
          text-[10px]
          font-semibold
          text-gray-600
          mb-1
        "
      >
        {label}
      </label>

      <div className="relative">
        {prefijo && (
          <span
            className="
              absolute
              left-3
              top-1/2
              -translate-y-1/2
              text-xs
              font-bold
              text-slate-500
              pointer-events-none
            "
          >
            {prefijo}
          </span>
        )}

        <input
          type={
            type
          }
          value={
            value
          }
          onChange={
            e =>
              onChange(
                e.target.value
              )
          }
          placeholder={
            placeholder
          }
          className={`
            w-full
            border
            border-slate-400
            rounded-lg
            py-2
            text-xs
            ${prefijo ? 'pl-7 pr-3' : 'px-3'}
          `}
        />
      </div>
    </div>
  )
}

// =========================================================
// SELECT
// =========================================================

function CampoSelect({
  label,
  value,
  onChange,
  options,
  permitirVacio = false,
}) {
  return (
    <div>
      <label
        className="
          block
          text-[10px]
          font-semibold
          text-gray-600
          mb-1
        "
      >
        {label}
      </label>

      <select
        value={
          value
        }
        onChange={
          e =>
            onChange(
              e.target.value
            )
        }
        className="
          w-full
          border
          border-gray-300
          rounded-lg
          px-3
          py-2
          text-xs
        "
      >
        <option value="">
          {permitirVacio
            ? 'Sin selección'
            : 'Seleccione...'}
        </option>

        {options.map(
          item => (
            <option
              key={
                item.value
              }
              value={
                item.value
              }
            >
              {item.label}
            </option>
          )
        )}
      </select>
    </div>
  )
}

// =========================================================
// TEXTAREA
// =========================================================

function CampoTextarea({
  label,
  value,
  onChange,
}) {
  return (
    <div>
      <label
        className="
          block
          text-[10px]
          font-semibold
          text-gray-600
          mb-1
        "
      >
        {label}
      </label>

      <textarea
        rows={3}
        value={
          value
        }
        onChange={
          e =>
            onChange(
              e.target.value
            )
        }
        className="
          w-full
          border
          border-gray-300
          rounded-lg
          px-3
          py-2
          text-xs
          resize-none
        "
      />
    </div>
  )
}