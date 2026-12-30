package pe.cafejunin.adapters.out.persistence;

import java.util.*;
import java.util.function.Supplier;
import pe.cafejunin.application.ports.output.*;
import pe.cafejunin.application.usecases.ConflictoException;
import pe.cafejunin.domain.entities.*;
import pe.cafejunin.domain.events.EventoDominio;

public final class MemoryStore
    implements LoteRepositoryPort,
        CalidadRepositoryPort,
        RiesgoRepositoryPort,
        EventoRepositoryPort,
        HistorialLotePort,
        EnviosPort,
        UnidadTrabajoPort {
  public static final UUID PARCELA_MIRADOR = UUID.fromString("11111111-1111-1111-1111-111111111111");
  private Map<UUID, Lote> lotes = new LinkedHashMap<>();
  private Map<UUID, EvaluacionCalidad> calidad = new LinkedHashMap<>();
  private Map<UUID, EvaluacionRiesgo> riesgos = new LinkedHashMap<>();
  private Map<UUID, Alerta> alertas = new LinkedHashMap<>();
  private Map<UUID, Envio> envios = new LinkedHashMap<>();
  private List<Envio.Novedad> novedades = new ArrayList<>();
  private List<EventoDominio> eventos = new ArrayList<>();

  @Override
  public List<Envio.Transportista> transportistas() {
    return List.of(new Envio.Transportista("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4", "Transportista de Satipo"));
  }

  @Override
  public synchronized List<Envio> envios(Optional<String> subject) {
    return envios.values().stream().filter(e -> subject.isEmpty() || subject.get().equals(e.transportista()))
        .sorted(Comparator.comparing(Envio::asignadoEn).reversed()).toList();
  }

  @Override
  public synchronized Optional<Envio> envioParaRegistro(UUID loteId) { return Optional.ofNullable(envios.get(loteId)); }
  @Override
  public synchronized void asignar(Envio envio) { envios.put(envio.loteId(), envio); }
  @Override
  public synchronized void despachar(Envio envio) { envios.put(envio.loteId(), envio); }
  @Override
  public synchronized void recibir(Envio envio) { envios.put(envio.loteId(), envio); }

  @Override
  public synchronized List<Envio.Novedad> novedades(UUID loteId) {
    return novedades.stream().filter(n -> n.loteId().equals(loteId)).toList();
  }

  @Override
  public synchronized void agregar(Envio.Novedad novedad) { novedades.add(novedad); }

  @Override
  public synchronized boolean existeParcela(UUID id) {
    return buscarParcela(id).isPresent();
  }

  @Override
  public synchronized Optional<Parcela> buscarParcela(UUID id) {
    return listarParcelas().stream().filter(p -> p.id().equals(id)).findFirst();
  }

  @Override
  public synchronized List<Parcela> listarParcelas() {
    return List.of(
        new Parcela(PARCELA_MIRADOR, "El Mirador", "Satipo, Junín", "operador-local"),
        new Parcela(
            UUID.fromString("22222222-2222-2222-2222-222222222222"),
            "La Esperanza",
            "Satipo, Junín",
            "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1"));
  }

  @Override
  public synchronized List<EvaluacionCalidad> calidadDe(UUID id) {
    return calidad.values().stream().filter(x -> x.loteId().equals(id)).toList();
  }

  @Override
  public synchronized Optional<EvaluacionRiesgo> buscarRiesgo(UUID id) {
    return Optional.ofNullable(riesgos.get(id));
  }

  @Override
  public synchronized List<EvaluacionRiesgo> riesgosDe(UUID id) {
    return riesgos.values().stream().filter(x -> x.loteId().equals(id)).toList();
  }

  @Override
  public synchronized Optional<Alerta> buscarAlerta(UUID id) {
    return Optional.ofNullable(alertas.get(id));
  }

  @Override
  public synchronized void actualizarPendiente(Alerta a) {
    var actual = alertas.get(a.id());
    if (actual == null || !actual.estado().equals("PENDIENTE"))
      throw new ConflictoException("La alerta ya fue revisada");
    alertas.put(a.id(), a);
  }

  @Override
  public synchronized Optional<Lote> buscarLote(UUID id) {
    return Optional.ofNullable(lotes.get(id));
  }

  @Override
  public synchronized List<Lote> listarLotes() {
    return List.copyOf(lotes.values());
  }

  @Override
  public synchronized void guardar(Lote lote) {
    if (lotes.containsKey(lote.id())) throw new ConflictoException("Lote duplicado");
    lotes.put(lote.id(), lote);
  }

  @Override
  public synchronized Optional<EvaluacionCalidad> buscarParaRegistro(UUID id) {
    return Optional.ofNullable(calidad.get(id));
  }

  @Override
  public synchronized void guardar(EvaluacionCalidad e) {
    if (calidad.containsKey(e.id())) throw new ConflictoException("Evaluación duplicada");
    calidad.put(e.id(), e);
  }

  @Override
  public synchronized void guardar(EvaluacionRiesgo e) {
    riesgos.put(e.id(), e);
  }

  @Override
  public synchronized void guardar(Alerta e) {
    alertas.put(e.id(), e);
  }

  @Override
  public synchronized List<Alerta> listarAlertas() {
    return List.copyOf(alertas.values());
  }

  @Override
  public synchronized void agregar(EventoDominio e) {
    eventos.add(e);
  }

  public synchronized List<EventoDominio> eventosPendientes() {
    return List.copyOf(eventos);
  }

  @Override
  public synchronized List<Hito> historialDe(UUID loteId) {
    return eventos.stream().filter(e -> e.agregadoId().equals(loteId))
        .map(e -> new Hito(e.id(), e.tipo(), e.ocurridoEn()))
        .sorted(Comparator.comparing(Hito::ocurridoEn)).toList();
  }

  @Override
  public synchronized <T> T ejecutar(Supplier<T> accion) {
    var l = new LinkedHashMap<>(lotes);
    var c = new LinkedHashMap<>(calidad);
    var r = new LinkedHashMap<>(riesgos);
    var a = new LinkedHashMap<>(alertas);
    var ev = new ArrayList<>(eventos);
    var viajes = new LinkedHashMap<>(envios);
    var registros = new ArrayList<>(novedades);
    try {
      return accion.get();
    } catch (RuntimeException | Error ex) {
      lotes = l;
      calidad = c;
      riesgos = r;
      alertas = a;
      eventos = ev;
      envios = viajes;
      novedades = registros;
      throw ex;
    }
  }
}
