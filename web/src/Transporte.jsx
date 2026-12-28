import React, { useEffect, useState } from "react";
import { api } from "./api";

const base = "/transporte/envios";
const corto = (id) => id.slice(0, 8);
const estadoEnvio = (envio) =>
  envio.recepcion ? "Recibido" : envio.salida ? "En tránsito" : "Por despachar";
const kg = (peso) => Number(peso).toFixed(3) + " kg";
const diferencia = (peso) => (peso > 0 ? "+" : "") + kg(peso);
const tipos = {
  CONTROL: "Control de ruta",
  DESVIO: "Desvío",
  DERRUMBE: "Derrumbe",
  FALLA_MECANICA: "Falla mecánica",
};
const fecha = (instante) =>
  new Date(instante).toLocaleString("es-PE", { timeZone: "America/Lima" });
const guardar = (ruta, datos) =>
  api(ruta, { method: "PUT", body: JSON.stringify(datos) });

export default function Transporte({ cuenta, lotes }) {
  const [seleccion, seleccionar] = useState(null);
  const supervisor = cuenta.roles.includes("SUPERVISOR");
  if (seleccion)
    return (
      <Ficha
        key={seleccion}
        loteId={seleccion}
        cuenta={cuenta}
        volver={() => seleccionar(null)}
      />
    );
  return <Lista supervisor={supervisor} lotes={lotes} abrir={seleccionar} />;
}

function Lista({ supervisor, lotes, abrir }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vigente = true;
    setError("");
    setLista(null);
    Promise.all([
      api(base),
      supervisor ? api("/transporte/transportistas") : [],
    ])
      .then(([envios, conductores]) => {
        if (vigente) setLista({ envios, conductores });
      })
      .catch((e) => {
        if (vigente) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [supervisor, intento]);
  async function asignar(e) {
    e.preventDefault();
    if (ocupado) return;
    const datos = new FormData(e.currentTarget);
    const lote = datos.get("lote");
    setOcupado(true);
    setError("");
    try {
      await guardar(base + "/" + lote, {
        transportista: datos.get("transportista"),
      });
      abrir(lote);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  const asignados = new Set(lista?.envios.map((e) => e.loteId));
  const disponibles = lotes.filter((l) => !asignados.has(l.id));
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          <button
            className="secondary"
            onClick={() => setIntento((i) => i + 1)}
          >
            Actualizar lista
          </button>
        </p>
      )}
      {!lista && !error && <p role="status">Cargando envíos…</p>}
      {lista && (
        <>
          {supervisor && (
            <section>
              <h2>Asignar un lote</h2>
              {!disponibles.length ? (
                <p>
                  Todos los lotes registrados están asignados o aún no hay
                  cosechas.
                </p>
              ) : !lista.conductores.length ? (
                <p>No hay transportistas habilitados.</p>
              ) : (
                <form onSubmit={asignar}>
                  <div className="form-grid">
                    <label>
                      Lote
                      <select required name="lote" defaultValue="">
                        <option value="">Selecciona un lote</option>
                        {disponibles.map((l) => (
                          <option key={l.id} value={l.id}>
                            {corto(l.id)} · {l.variedad} · {l.peso.kilogramos}{" "}
                            kg
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Transportista
                      <select required name="transportista" defaultValue="">
                        <option value="">Selecciona un transportista</option>
                        {lista.conductores.map((t) => (
                          <option key={t.subject} value={t.subject}>
                            {t.nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button disabled={ocupado}>Asignar envío</button>
                </form>
              )}
            </section>
          )}
          <section>
            <h2>{supervisor ? "Seguimiento de envíos" : "Envíos asignados"}</h2>
            {!lista.envios.length && <p>Sin envíos asignados.</p>}
            {lista.envios.map((envio) => (
              <article className="alert-row" key={envio.loteId}>
                <div>
                  <span className="pill">{estadoEnvio(envio)}</span>
                  <h3>Lote {corto(envio.loteId)}</h3>
                  {supervisor && (
                    <p>
                      {lista.conductores.find(
                        (t) => t.subject === envio.transportista,
                      )?.nombre ?? envio.transportista}
                    </p>
                  )}
                  <small>Asignado el {fecha(envio.asignadoEn)}</small>
                </div>
                <button
                  className="secondary"
                  onClick={() => abrir(envio.loteId)}
                >
                  Ver envío
                </button>
              </article>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function Ficha({ loteId, cuenta, volver }) {
  const ruta = base + "/" + loteId;
  const [ficha, setFicha] = useState(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [incidencia, setIncidencia] = useState(false);
  const [confirmacion, setConfirmacion] = useState("");
  const [operacion, setOperacion] = useState(() => crypto.randomUUID());
  const seguimiento =
    cuenta.roles.includes("SUPERVISOR") &&
    !cuenta.roles.includes("TRANSPORTISTA");
  useEffect(() => {
    let vigente = true;
    let temporizador;
    setError("");
    async function consultar() {
      try {
        const f = await api(ruta);
        if (!vigente) return;
        setError("");
        setFicha((anterior) =>
          anterior?.envio.recepcion && !f.envio.recepcion ? anterior : f,
        );
        if (f.envio.recepcion) return;
        const siguiente = crypto.randomUUID();
        setOperacion((id) =>
          f.novedades.some((n) => n.id === id) ? siguiente : id,
        );
      } catch (e) {
        if (!vigente) return;
        if (e.status === 401 || e.status === 403) {
          setFicha(null);
          setError(e.message);
          return;
        }
        setError("No se pudo actualizar el trayecto. " + e.message);
      }
      if (vigente && seguimiento) temporizador = setTimeout(consultar, 15000);
    }
    consultar();
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [ruta, intento, seguimiento]);

  async function registrar(e) {
    e.preventDefault();
    if (ocupado) return;
    const form = e.currentTarget;
    const datos = Object.fromEntries(new FormData(form));
    setOcupado(true);
    setError("");
    setConfirmacion("");
    try {
      if (!ficha.envio.salida) {
        const envio = await guardar(ruta + "/despacho", {
          placa: datos.placa,
          pesoCargaKg: Number(datos.peso),
        });
        setFicha({ ...ficha, envio });
        setConfirmacion("Salida registrada. El envío está en tránsito.");
      } else {
        const novedad = await guardar(ruta + "/novedades/" + operacion, {
          tipo: incidencia ? datos.tipo : "CONTROL",
          lugar: datos.lugar,
          descripcion: incidencia ? datos.descripcion : datos.observaciones,
        });
        setFicha({ ...ficha, novedades: [...ficha.novedades, novedad] });
        setOperacion(crypto.randomUUID());
        form.reset();
        setIncidencia(false);
        setConfirmacion(
          (incidencia ? "Incidencia reportada en " : "Paso registrado en ") +
            novedad.lugar +
            ".",
        );
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }
  const conductor =
    cuenta.roles.includes("TRANSPORTISTA") &&
    cuenta.subject === ficha?.envio.transportista;
  return (
    <section className="ficha-transporte">
      <button className="secondary" onClick={volver}>
        Volver a envíos
      </button>
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          <button
            className="secondary"
            onClick={() => setIntento((n) => n + 1)}
          >
            Actualizar envío
          </button>
        </p>
      )}
      {!ficha && !error && <p role="status">Cargando envío…</p>}
      {ficha && (
        <>
          <h2>
            Lote {corto(loteId)} · {ficha.lote.variedad}
          </h2>
          <p>
            {ficha.lote.peso.kilogramos} kg de cosecha ·{" "}
            {estadoEnvio(ficha.envio)}
          </p>
          <div className="section-title">
            <h3>Historial del trayecto</h3>
            {cuenta.roles.includes("SUPERVISOR") && (
              <button
                className="secondary"
                onClick={() => setIntento((n) => n + 1)}
              >
                Actualizar seguimiento
              </button>
            )}
          </div>
          {seguimiento && !error && !ficha.envio.recepcion && (
            <small>El historial se actualiza cada 15 segundos.</small>
          )}
          <ol className="movimientos" aria-live="polite">
            <li>Asignación · {fecha(ficha.envio.asignadoEn)}</li>
            {ficha.envio.salida && (
              <li>
                <strong>Salida registrada</strong> · {fecha(ficha.envio.salida)}{" "}
                · {ficha.envio.placa} · {ficha.envio.pesoCargaKg} kg
              </li>
            )}
            {ficha.novedades.map((n) => (
              <li
                key={n.id}
                className={n.tipo === "CONTROL" ? undefined : "incidencia-ruta"}
              >
                {n.tipo !== "CONTROL" && (
                  <span className="marca-incidencia">Incidencia</span>
                )}
                <strong>
                  {tipos[n.tipo]} · {n.lugar}
                </strong>{" "}
                · {fecha(n.registradaEn)}
                {n.descripcion && <p>{n.descripcion}</p>}
              </li>
            ))}
            {ficha.envio.recepcion && (
              <li>
                <strong>Recepción en {ficha.envio.recepcion.destino}</strong> ·{" "}
                {fecha(ficha.envio.recepcion.recibidoEn)}
              </li>
            )}
          </ol>
          {ficha.envio.recepcion ? (
            <Comprobante envio={ficha.envio} />
          ) : (
            cuenta.roles.includes("SUPERVISOR") &&
            ficha.envio.salida && (
              <Recepcion
                envio={ficha.envio}
                confirmar={async (datos) => {
                  const envio = await guardar(ruta + "/recepcion", datos);
                  setFicha((actual) => ({ ...actual, envio }));
                  setError("");
                  setConfirmacion("Recepción registrada. Envío cerrado.");
                }}
              />
            )
          )}
          {confirmacion && (
            <p className="success" role="status">
              {confirmacion}
            </p>
          )}
          {conductor && !ficha.envio.recepcion && (
            <form
              key={ficha.envio.salida ? "ruta" : "salida"}
              onSubmit={registrar}
              className="form-panel"
            >
              <h3>
                {ficha.envio.salida
                  ? "Registrar en el trayecto"
                  : "Registrar salida"}
              </h3>
              {!ficha.envio.salida ? (
                <>
                  <label>
                    Placa del vehículo
                    <input
                      name="placa"
                      required
                      pattern="[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}"
                      placeholder="ABC-123"
                      maxLength="7"
                    />
                  </label>
                  <label>
                    Peso de carga (kg)
                    <input
                      name="peso"
                      type="number"
                      required
                      min="0.001"
                      max={ficha.lote.peso.kilogramos}
                      step="0.001"
                    />
                  </label>
                  <p>Al confirmar se registrará la hora de salida.</p>
                </>
              ) : (
                <>
                  <fieldset className="accion-trayecto" disabled={ocupado}>
                    <legend>¿Qué ocurrió en el trayecto?</legend>
                    <div>
                      <label>
                        <input
                          type="radio"
                          name="accion"
                          value="control"
                          checked={!incidencia}
                          onChange={() => setIncidencia(false)}
                        />
                        <span>
                          <strong>Control de ruta</strong>
                          <small>Pasé por un punto del recorrido.</small>
                        </span>
                      </label>
                      <label>
                        <input
                          type="radio"
                          name="accion"
                          value="incidencia"
                          checked={incidencia}
                          onChange={() => setIncidencia(true)}
                        />
                        <span>
                          <strong>Incidencia</strong>
                          <small>Ocurrió un problema durante el viaje.</small>
                        </span>
                      </label>
                    </div>
                  </fieldset>
                  <label>
                    Punto de ruta
                    <input
                      name="lugar"
                      required
                      maxLength="160"
                      placeholder="Localidad o punto de control"
                    />
                  </label>
                  <fieldset
                    className="campos-trayecto"
                    hidden={incidencia}
                    disabled={incidencia || ocupado}
                  >
                    <label>
                      Observaciones (opcional)
                      <textarea name="observaciones" maxLength="1000" />
                    </label>
                  </fieldset>
                  <fieldset
                    className="campos-trayecto"
                    hidden={!incidencia}
                    disabled={!incidencia || ocupado}
                  >
                    <label>
                      Tipo de incidencia
                      <select name="tipo" required defaultValue="">
                        <option value="" disabled>
                          Selecciona el problema
                        </option>
                        {Object.entries(tipos)
                          .filter(([k]) => k !== "CONTROL")
                          .map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Descripción de la incidencia
                      <textarea name="descripcion" maxLength="1000" required />
                    </label>
                  </fieldset>
                </>
              )}
              <button disabled={ocupado}>
                {ocupado
                  ? "Guardando…"
                  : ficha.envio.salida
                    ? incidencia
                      ? "Reportar incidencia"
                      : "Registrar paso"
                    : "Confirmar salida"}
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function Comprobante({ envio }) {
  const r = envio.recepcion;
  return (
    <div className="recepcion">
      <h3>Envío cerrado · {r.destino}</h3>
      <p>
        El café se recibió{" "}
        {r.estado === "CONFORME" ? "conforme" : "con observaciones"}.
      </p>
      <div className="pesos">
        <span>
          Despachado <strong>{kg(envio.pesoCargaKg)}</strong>
        </span>
        <span>
          Recibido <strong>{kg(r.pesoRecibidoKg)}</strong>
        </span>
        <span>
          Diferencia <strong>{diferencia(r.diferenciaKg)}</strong>
        </span>
      </div>
      {r.observaciones && <p>{r.observaciones}</p>}
    </div>
  );
}

function Recepcion({ envio, confirmar }) {
  const [peso, cambiarPeso] = useState("");
  const [estado, cambiarEstado] = useState("");
  const [error, mostrarError] = useState("");
  const [ocupado, bloquear] = useState(false);
  const [revision, revisar] = useState(null);
  const valor = peso.trim().replace(",", ".");
  const valido = /^\d{1,8}(\.\d{1,3})?$/.test(valor) && Number(valor) > 0;
  const delta = valido
    ? (Math.round(Number(valor) * 1000) -
        Math.round(envio.pesoCargaKg * 1000)) /
      1000
    : null;
  const requiereNota = estado === "OBSERVADO" || (valido && delta !== 0);

  async function enviar(e) {
    e.preventDefault();
    if (ocupado) return;
    mostrarError("");
    if (!revision) {
      const f = new FormData(e.currentTarget);
      const destino = f.get("destino").trim();
      const observaciones = f.get("observaciones").trim();
      if (!destino || !valido || !estado)
        return mostrarError(
          "Completa el destino, el peso positivo con hasta tres decimales y el estado del café.",
        );
      if (requiereNota && !observaciones)
        return mostrarError(
          "Explica la diferencia de peso o el estado del café.",
        );
      revisar({
        destino,
        pesoRecibidoKg: Number(valor),
        estado,
        observaciones,
      });
      return;
    }
    bloquear(true);
    try {
      await confirmar(revision);
    } catch (e) {
      mostrarError(e.message || "No se pudo confirmar la recepción.");
    } finally {
      bloquear(false);
    }
  }
  return (
    <form className="recepcion" onSubmit={enviar}>
      <h3>Recepción en destino</h3>
      <fieldset disabled={!!revision} hidden={!!revision}>
        <div className="form-grid">
          <label>
            Destino
            <input
              name="destino"
              placeholder="Centro de acopio o almacén"
              required
              maxLength={160}
            />
          </label>
          <label>
            Peso recibido (kg)
            <input
              inputMode="decimal"
              required
              value={peso}
              onChange={(e) => cambiarPeso(e.target.value)}
              placeholder="0,000"
            />
          </label>
          <label>
            Estado del café
            <select
              required
              value={estado}
              onChange={(e) => cambiarEstado(e.target.value)}
            >
              <option value="" disabled>
                Selecciona el estado
              </option>
              <option value="CONFORME">Conforme</option>
              <option value="OBSERVADO">Observado</option>
            </select>
          </label>
        </div>
        <label>
          Observaciones {requiereNota ? "(obligatorias)" : "(opcionales)"}
          <textarea
            name="observaciones"
            maxLength={1000}
            required={requiereNota}
            placeholder="Describe el estado del café o explica la diferencia de peso"
          />
        </label>
      </fieldset>
      {revision && (
        <div>
          <strong>
            {revision.destino} ·{" "}
            {estado === "CONFORME" ? "Conforme" : "Observado"}
          </strong>
          <p>{revision.observaciones}</p>
          <p>
            Al confirmar, se cerrará el envío y no se podrán registrar más
            movimientos.
          </p>
        </div>
      )}
      <div className="pesos" aria-live="polite">
        <span>
          Despachado <strong>{kg(envio.pesoCargaKg)}</strong>
        </span>
        <span>
          Recibido <strong>{valido ? kg(valor) : "—"}</strong>
        </span>
        <span>
          Diferencia <strong>{valido ? diferencia(delta) : "—"}</strong>
        </span>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="section-title">
        {revision && (
          <button
            type="button"
            className="secondary"
            disabled={ocupado}
            onClick={() => {
              revisar(null);
              mostrarError("");
            }}
          >
            Corregir datos
          </button>
        )}
        <button disabled={ocupado} type="submit">
          {ocupado
            ? "Guardando…"
            : revision
              ? "Confirmar recepción y cerrar envío"
              : "Revisar recepción"}
        </button>
      </div>
    </form>
  );
}
