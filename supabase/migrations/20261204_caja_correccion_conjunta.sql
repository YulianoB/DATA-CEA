-- DATA-CEA | Corrección conjunta de obligación y recibo multiconcepto
-- Aplicar en cada base empresarial Supabase antes de usar el nuevo botón.
-- NO modifica datos existentes al instalarse.
CREATE OR REPLACE FUNCTION public.caja_corregir_obligacion_recibo_conjunto(
  p_cuenta_id bigint,
  p_recibo_id bigint,
  p_componentes jsonb,
  p_motivo text,
  p_usuario text,
  p_valor_recibido numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cuenta public.cuentas_aprendiz%ROWTYPE;
  v_recibo public.recibos_caja%ROWTYPE;
  v_det public.cuentas_aprendiz_detalle%ROWTYPE;
  v_app public.recibos_caja_detalle%ROWTYPE;
  v_elemento jsonb;
  v_detalle_id bigint;
  v_nuevo numeric;
  v_total numeric := 0;
  v_suma_original numeric := 0;
  v_count integer;
  v_nuevos jsonb := '{}'::jsonb;
  v_antes jsonb;
  v_despues jsonb;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_usuario text := btrim(coalesce(p_usuario, ''));
BEGIN
  IF p_cuenta_id IS NULL OR p_recibo_id IS NULL OR
     jsonb_typeof(p_componentes) IS DISTINCT FROM 'array' OR
     jsonb_array_length(p_componentes) NOT BETWEEN 2 AND 20 OR
     length(v_motivo) NOT BETWEEN 8 AND 500 OR length(v_usuario) NOT BETWEEN 1 AND 150 OR
     p_valor_recibido IS NULL OR p_valor_recibido <= 0 OR
     p_valor_recibido <> round(p_valor_recibido, 2) THEN
    RAISE EXCEPTION 'Datos de corrección inválidos. Revise importes y motivo.';
  END IF;

  -- Evita alteraciones simultáneas de esta obligación.
  SELECT * INTO STRICT v_cuenta
  FROM public.cuentas_aprendiz WHERE id = p_cuenta_id FOR UPDATE;
  IF v_cuenta.estado <> 'PAZ_Y_SALVO' OR v_cuenta.valor_total <= 0 THEN
    RAISE EXCEPTION 'Esta corrección conjunta solo admite obligaciones previamente pagadas por completo.';
  END IF;

  SELECT * INTO STRICT v_recibo
  FROM public.recibos_caja
  WHERE id = p_recibo_id AND cuenta_id = p_cuenta_id
  FOR UPDATE;
  IF v_recibo.estado <> 'ACTIVO' OR v_recibo.valor <> v_cuenta.valor_total OR
     v_recibo.tipo_origen IS DISTINCT FROM 'MATRICULA' THEN
    RAISE EXCEPTION 'El recibo no corresponde a una matrícula totalmente pagada y activa.';
  END IF;

  SELECT count(*) INTO v_count FROM public.recibos_caja
  WHERE cuenta_id = p_cuenta_id AND estado = 'ACTIVO';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Solo se permite la corrección conjunta si existe un único recibo activo.';
  END IF;

  -- Dos defensas frente a cierres de Caja: intervalo del movimiento
  -- y cierre diario de la fecha financiera del recibo.
  IF EXISTS (
    SELECT 1 FROM public.cierres_caja cc
    WHERE cc.estado = 'CERRADO'
      AND (
        v_recibo.created_at BETWEEN cc.periodo_desde AND cc.periodo_hasta
        OR cc.fecha = v_recibo.fecha
      )
  ) THEN
    RAISE EXCEPTION 'La caja correspondiente al recibo está cerrada. Requiere procedimiento administrativo.';
  END IF;

  SELECT count(*) INTO v_count FROM public.cuentas_aprendiz_detalle
  WHERE cuenta_id = p_cuenta_id;
  IF v_count <> jsonb_array_length(p_componentes) THEN
    RAISE EXCEPTION 'Se deben incluir exactamente todos los componentes de la obligación.';
  END IF;
  SELECT count(*) INTO v_count FROM public.recibos_caja_detalle
  WHERE recibo_id = p_recibo_id;
  IF v_count <> jsonb_array_length(p_componentes) THEN
    RAISE EXCEPTION 'El recibo no tiene una aplicación por cada concepto. No se puede corregir automáticamente.';
  END IF;

  -- Lectura y bloqueo ordenado de los detalles originales.
  PERFORM 1 FROM public.cuentas_aprendiz_detalle
  WHERE cuenta_id = p_cuenta_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.recibos_caja_detalle
  WHERE recibo_id = p_recibo_id ORDER BY id FOR UPDATE;

  FOR v_elemento IN SELECT value FROM jsonb_array_elements(p_componentes)
  LOOP
    IF jsonb_typeof(v_elemento) <> 'object' OR
       NOT (v_elemento ? 'id' AND v_elemento ? 'valor') OR
       (v_elemento->>'id') !~ '^[0-9]+$' OR
       (v_elemento->>'valor') !~ '^[0-9]+([.][0-9]{1,2})? THEN
      RAISE EXCEPTION 'Cada componente requiere ID e importe decimal válido.';
    END IF;
    v_detalle_id := (v_elemento->>'id')::bigint;
    v_nuevo := (v_elemento->>'valor')::numeric;
    IF v_nuevo < 0 OR v_nuevo <> round(v_nuevo, 2) OR v_nuevos ? v_detalle_id::text THEN
      RAISE EXCEPTION 'Existe un importe inválido o un componente duplicado.';
    END IF;
    SELECT * INTO STRICT v_det FROM public.cuentas_aprendiz_detalle
    WHERE id = v_detalle_id AND cuenta_id = p_cuenta_id;
    SELECT * INTO STRICT v_app FROM public.recibos_caja_detalle
    WHERE recibo_id = p_recibo_id AND cuenta_detalle_id = v_detalle_id;
    IF v_det.valor <> v_app.valor THEN
      RAISE EXCEPTION 'La aplicación del concepto % no coincide con su obligación.', v_detalle_id;
    END IF;
    v_suma_original := v_suma_original + v_app.valor;
    v_total := v_total + v_nuevo;
    v_nuevos := v_nuevos || jsonb_build_object(v_detalle_id::text, v_nuevo);
  END LOOP;

  IF v_suma_original <> v_recibo.valor OR v_total <> p_valor_recibido OR v_total <= 0 THEN
    RAISE EXCEPTION 'El total de conceptos, aplicaciones y valor recibido no coincide.';
  END IF;
  IF v_total = v_cuenta.valor_total AND v_total = v_recibo.valor AND
    NOT EXISTS (
      SELECT 1 FROM public.cuentas_aprendiz_detalle d
      WHERE d.cuenta_id = p_cuenta_id
        AND d.valor IS DISTINCT FROM (v_nuevos->>d.id::text)::numeric
    ) THEN
    RAISE EXCEPTION 'No hay cambios de valor por registrar.';
  END IF;

  SELECT jsonb_build_object(
    'cuenta', to_jsonb(v_cuenta), 'recibo', to_jsonb(v_recibo),
    'componentes', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.id),'[]'::jsonb)
       FROM public.cuentas_aprendiz_detalle d WHERE d.cuenta_id=p_cuenta_id),
    'aplicaciones', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]'::jsonb)
       FROM public.recibos_caja_detalle a WHERE a.recibo_id=p_recibo_id)
  ) INTO v_antes;

  UPDATE public.recibos_caja_detalle a
  SET valor = (v_nuevos->>a.cuenta_detalle_id::text)::numeric
  WHERE a.recibo_id = p_recibo_id;

  UPDATE public.cuentas_aprendiz_detalle d
  SET valor = (v_nuevos->>d.id::text)::numeric, updated_at = now()
  WHERE d.cuenta_id = p_cuenta_id;

  UPDATE public.recibos_caja
  SET valor = v_total, updated_at = now()
  WHERE id = p_recibo_id;

  UPDATE public.cuentas_aprendiz
  SET valor_total = v_total, estado = 'PAZ_Y_SALVO', updated_at = now()
  WHERE id = p_cuenta_id;

  -- Verificar totales al final de la misma transacción.
  IF (SELECT sum(valor) FROM public.recibos_caja_detalle WHERE recibo_id=p_recibo_id) <> v_total OR
     (SELECT sum(valor) FROM public.cuentas_aprendiz_detalle WHERE cuenta_id=p_cuenta_id) <> v_total OR
     (SELECT valor FROM public.recibos_caja WHERE id=p_recibo_id) <> v_total THEN
    RAISE EXCEPTION 'La conciliación financiera falló. No se guardó ningún cambio.';
  END IF;

  SELECT jsonb_build_object(
    'cuenta', (SELECT to_jsonb(c) FROM public.cuentas_aprendiz c WHERE id=p_cuenta_id),
    'recibo', (SELECT to_jsonb(r) FROM public.recibos_caja r WHERE id=p_recibo_id),
    'componentes', (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id)
      FROM public.cuentas_aprendiz_detalle d WHERE d.cuenta_id=p_cuenta_id),
    'aplicaciones', (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id)
      FROM public.recibos_caja_detalle a WHERE a.recibo_id=p_recibo_id)
  ) INTO v_despues;

  -- La auditoría es obligatoria; si falla, PostgreSQL revierte toda la operación.
  INSERT INTO public.auditoria_caja(
    usuario, accion, entidad, entidad_id, documento,
    consecutivo_referencia, descripcion, datos_anteriores, datos_nuevos,
    motivo, observaciones, origen
  ) VALUES (
    v_usuario, 'CORRECCION_FINANCIERA_CONJUNTA', 'CUENTA_APRENDIZ',
    p_cuenta_id, v_cuenta.documento, v_recibo.referencia_pago,
    'Corrección conjunta de obligación y recibo multiconcepto sin cambiar matrícula, consecutivo, fecha ni medio.',
    v_antes, v_despues, v_motivo,
    'Importe efectivamente recibido confirmado en caja: ' || v_total::text,
    'API_CAJA'
  );

  RETURN jsonb_build_object(
    'cuenta_id', p_cuenta_id, 'recibo_id', p_recibo_id,
    'valor_total', v_total, 'estado', 'PAZ_Y_SALVO'
  );
END;
$$;

-- No exponer esta operación a conexiones de navegador / roles públicos.
REVOKE ALL ON FUNCTION public.caja_corregir_obligacion_recibo_conjunto(
  bigint,bigint,jsonb,text,text,numeric
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caja_corregir_obligacion_recibo_conjunto(
  bigint,bigint,jsonb,text,text,numeric
) TO service_role;
 THEN
      RAISE EXCEPTION 'Cada componente requiere ID e importe decimal válido.';
    END IF;
    v_detalle_id := (v_elemento->>'id')::bigint;
    v_nuevo := (v_elemento->>'valor')::numeric;
    IF v_nuevo < 0 OR v_nuevo <> round(v_nuevo, 2) OR v_nuevos ? v_detalle_id::text THEN
      RAISE EXCEPTION 'Existe un importe inválido o un componente duplicado.';
    END IF;
    SELECT * INTO STRICT v_det FROM public.cuentas_aprendiz_detalle
    WHERE id = v_detalle_id AND cuenta_id = p_cuenta_id;
    SELECT * INTO STRICT v_app FROM public.recibos_caja_detalle
    WHERE recibo_id = p_recibo_id AND cuenta_detalle_id = v_detalle_id;
    IF v_det.valor <> v_app.valor THEN
      RAISE EXCEPTION 'La aplicación del concepto % no coincide con su obligación.', v_detalle_id;
    END IF;
    v_suma_original := v_suma_original + v_app.valor;
    v_total := v_total + v_nuevo;
    v_nuevos := v_nuevos || jsonb_build_object(v_detalle_id::text, v_nuevo);
  END LOOP;

  IF v_suma_original <> v_recibo.valor OR v_total <> p_valor_recibido OR v_total <= 0 THEN
    RAISE EXCEPTION 'El total de conceptos, aplicaciones y valor recibido no coincide.';
  END IF;
  IF v_total = v_cuenta.valor_total AND v_total = v_recibo.valor AND
    NOT EXISTS (
      SELECT 1 FROM public.cuentas_aprendiz_detalle d
      WHERE d.cuenta_id = p_cuenta_id
        AND d.valor IS DISTINCT FROM (v_nuevos->>d.id::text)::numeric
    ) THEN
    RAISE EXCEPTION 'No hay cambios de valor por registrar.';
  END IF;

  SELECT jsonb_build_object(
    'cuenta', to_jsonb(v_cuenta), 'recibo', to_jsonb(v_recibo),
    'componentes', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.id),'[]'::jsonb)
       FROM public.cuentas_aprendiz_detalle d WHERE d.cuenta_id=p_cuenta_id),
    'aplicaciones', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id),'[]'::jsonb)
       FROM public.recibos_caja_detalle a WHERE a.recibo_id=p_recibo_id)
  ) INTO v_antes;

  UPDATE public.recibos_caja_detalle a
  SET valor = (v_nuevos->>a.cuenta_detalle_id::text)::numeric
  WHERE a.recibo_id = p_recibo_id;

  UPDATE public.cuentas_aprendiz_detalle d
  SET valor = (v_nuevos->>d.id::text)::numeric, updated_at = now()
  WHERE d.cuenta_id = p_cuenta_id;

  UPDATE public.recibos_caja
  SET valor = v_total, updated_at = now()
  WHERE id = p_recibo_id;

  UPDATE public.cuentas_aprendiz
  SET valor_total = v_total, estado = 'PAZ_Y_SALVO', updated_at = now()
  WHERE id = p_cuenta_id;

  -- Verificar totales al final de la misma transacción.
  IF (SELECT sum(valor) FROM public.recibos_caja_detalle WHERE recibo_id=p_recibo_id) <> v_total OR
     (SELECT sum(valor) FROM public.cuentas_aprendiz_detalle WHERE cuenta_id=p_cuenta_id) <> v_total OR
     (SELECT valor FROM public.recibos_caja WHERE id=p_recibo_id) <> v_total THEN
    RAISE EXCEPTION 'La conciliación financiera falló. No se guardó ningún cambio.';
  END IF;

  SELECT jsonb_build_object(
    'cuenta', (SELECT to_jsonb(c) FROM public.cuentas_aprendiz c WHERE id=p_cuenta_id),
    'recibo', (SELECT to_jsonb(r) FROM public.recibos_caja r WHERE id=p_recibo_id),
    'componentes', (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id)
      FROM public.cuentas_aprendiz_detalle d WHERE d.cuenta_id=p_cuenta_id),
    'aplicaciones', (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id)
      FROM public.recibos_caja_detalle a WHERE a.recibo_id=p_recibo_id)
  ) INTO v_despues;

  -- La auditoría es obligatoria; si falla, PostgreSQL revierte toda la operación.
  INSERT INTO public.auditoria_caja(
    usuario, accion, entidad, entidad_id, documento,
    consecutivo_referencia, descripcion, datos_anteriores, datos_nuevos,
    motivo, observaciones, origen
  ) VALUES (
    v_usuario, 'CORRECCION_FINANCIERA_CONJUNTA', 'CUENTA_APRENDIZ',
    p_cuenta_id, v_cuenta.documento, v_recibo.referencia_pago,
    'Corrección conjunta de obligación y recibo multiconcepto sin cambiar matrícula, consecutivo, fecha ni medio.',
    v_antes, v_despues, v_motivo,
    'Importe efectivamente recibido confirmado en caja: ' || v_total::text,
    'API_CAJA'
  );

  RETURN jsonb_build_object(
    'cuenta_id', p_cuenta_id, 'recibo_id', p_recibo_id,
    'valor_total', v_total, 'estado', 'PAZ_Y_SALVO'
  );
END;
$$;

-- No exponer esta operación a conexiones de navegador / roles públicos.
REVOKE ALL ON FUNCTION public.caja_corregir_obligacion_recibo_conjunto(
  bigint,bigint,jsonb,text,text,numeric
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caja_corregir_obligacion_recibo_conjunto(
  bigint,bigint,jsonb,text,text,numeric
) TO service_role;
