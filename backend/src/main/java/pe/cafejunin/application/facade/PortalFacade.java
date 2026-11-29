package pe.cafejunin.application.facade;

import java.util.List;
import java.util.UUID;

import pe.cafejunin.application.ports.input.EvaluarRiesgoUseCase;
import pe.cafejunin.application.ports.input.PortalUseCase;
import pe.cafejunin.application.ports.input.RegistrarCalidadUseCase;
import pe.cafejunin.application.ports.input.RegistrarCosechaUseCase;
import pe.cafejunin.application.ports.input.RevisarAlertaUseCase;
import pe.cafejunin.application.ports.output.CalidadRepositoryPort;
import pe.cafejunin.application.ports.output.CuentaActualPort;
import pe.cafejunin.application.ports.output.HistorialLotePort;
import pe.cafejunin.application.ports.output.LoteRepositoryPort;
import pe.cafejunin.application.ports.output.RiesgoRepositoryPort;
import pe.cafejunin.application.usecases.NoEncontradoException;
import pe.cafejunin.application.usecases.ProhibidoException;
import pe.cafejunin.domain.entities.Alerta;
import pe.cafejunin.domain.entities.Cuenta;
import pe.cafejunin.domain.entities.EvaluacionCalidad;
import pe.cafejunin.domain.entities.EvaluacionRiesgo;
import pe.cafejunin.domain.entities.Lote;
import pe.cafejunin.domain.entities.Parcela;
import pe.cafejunin.domain.valueobjects.Probabilidad;

// Facade: coordina acceso y consultas del portal; las reglas de revisión/cosecha permanecen en sus
// casos de uso.
public final class PortalFacade implements PortalUseCase {
  private final CuentaActualPort identidad;
  private final HistorialLotePort historial;
  private final LoteRepositoryPort lotes;
  private final CalidadRepositoryPort evaluaciones;
  private final RiesgoRepositoryPort riesgos;
  private final RegistrarCosechaUseCase cosecha;
  private final RegistrarCalidadUseCase calidad;
  private final EvaluarRiesgoUseCase riesgo;
  private final RevisarAlertaUseCase revision;

  public PortalFacade(
      CuentaActualPort identidad,
      HistorialLotePort historial,
      LoteRepositoryPort lotes,
      CalidadRepositoryPort evaluaciones,
      RiesgoRepositoryPort riesgos,
      RegistrarCosechaUseCase cosecha,
      RegistrarCalidadUseCase calidad,
      EvaluarRiesgoUseCase riesgo,
      RevisarAlertaUseCase revision) {
    this.identidad = identidad;
    this.historial = historial;
    this.lotes = lotes;
    this.evaluaciones = evaluaciones;
    this.riesgos = riesgos;
    this.cosecha = cosecha;
    this.calidad = calidad;
    this.riesgo = riesgo;
    this.revision = revision;
  }

  @Override
  public Cuenta cuenta() {
    return identidad.actual();
  }

  private void exige(String rol) {
    if (!cuenta().tiene(rol)) throw new ProhibidoException();
  }

  private boolean lee(Lote lote) {
    var cuentaActual = cuenta();
    if (cuentaActual.tiene("SUPERVISOR") || cuentaActual.tiene("CATADOR")) return true;
    return cuentaActual.tiene("PRODUCTOR")
        && lotes.buscarParcela(lote.parcelaId())
            .map(p -> p.propietarioSubject().equals(cuentaActual.subject()))
            .orElse(false);
  }

  private Lote autorizado(UUID id) {
    var registro = lotes.buscarLote(id).orElseThrow(() -> new NoEncontradoException("Lote no encontrado"));
    if (!lee(registro)) throw new ProhibidoException();
    return registro;
  }

  @Override
  public List<Parcela> parcelas() {
    var cuentaActual = cuenta();
    return lotes.listarParcelas().stream()
        .filter(
            p ->
                cuentaActual.tiene("SUPERVISOR")
                    || cuentaActual.tiene("CATADOR")
                    || p.propietarioSubject().equals(cuentaActual.subject()))
        .toList();
  }

  @Override
  public List<Lote> lotes() {
    return lotes.listarLotes().stream().filter(this::lee).toList();
  }

  @Override
  public List<Alerta> alertas() {
    exige("SUPERVISOR");
    return riesgos.listarAlertas();
  }

  @Override
  public DetalleAlerta detalleAlerta(UUID id) {
    exige("SUPERVISOR");
    var alerta = riesgos.buscarAlerta(id)
        .orElseThrow(() -> new NoEncontradoException("Alerta no encontrada"));
    var evaluacion = riesgos.buscarRiesgo(alerta.evaluacionRiesgoId())
        .filter(e -> e.loteId().equals(alerta.loteId()))
        .orElseThrow(() -> new NoEncontradoException("No se encontró la evaluación que originó la alerta"));
    var lote = autorizado(alerta.loteId());
    var parcela = lotes.buscarParcela(lote.parcelaId())
        .orElseThrow(() -> new NoEncontradoException("Parcela no encontrada"));
    return new DetalleAlerta(alerta, lote, parcela, evaluacion, Probabilidad.UMBRAL_ALERTA);
  }

  @Override
  public Detalle detalle(UUID id) {
    var lote = autorizado(id);
    boolean supervisor = cuenta().tiene("SUPERVISOR");
    var hitos = historial.historialDe(id).stream()
        .filter(h -> supervisor || h.tipo().equals("CosechaRegistrada")
            || h.tipo().equals("EvaluacionCalidadRegistrada")).toList();
    return new Detalle(
        lote,
        evaluaciones.calidadDe(id),
        supervisor ? riesgos.riesgosDe(id) : List.of(),
        supervisor
            ? riesgos.listarAlertas().stream().filter(registro -> registro.loteId().equals(id)).toList()
            : List.of(), hitos);
  }

  @Override
  public Lote cosecha(Lote lote) {
    exige("PRODUCTOR");
    var p =
        lotes.buscarParcela(lote.parcelaId())
            .orElseThrow(() -> new NoEncontradoException("Parcela no encontrada"));
    if (!p.propietarioSubject().equals(cuenta().subject())) throw new ProhibidoException();
    return cosecha.ejecutar(lote);
  }

  @Override
  public EvaluacionCalidad calidad(RegistrarCalidadUseCase.Solicitud solicitud) {
    return calidad.ejecutar(solicitud, cuenta());
  }

  @Override
  public EvaluacionRiesgo riesgo(UUID id, double humedad, double horasDemora) {
    exige("SUPERVISOR");
    autorizado(id);
    return riesgo.ejecutar(id, humedad, horasDemora);
  }

  @Override
  public Alerta revisar(UUID id, UUID op, String decision, String motivo, String instruccion) {
    exige("SUPERVISOR");
    return revision.ejecutar(id, op, decision, motivo, instruccion, cuenta().subject());
  }
}
