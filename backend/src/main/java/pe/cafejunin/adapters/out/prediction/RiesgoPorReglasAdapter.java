package pe.cafejunin.adapters.out.prediction;

import pe.cafejunin.application.ports.output.PrediccionRiesgoPort;
import pe.cafejunin.domain.valueobjects.Probabilidad;

// Estimación por reglas sin calibración agronómica.
public final class RiesgoPorReglasAdapter implements PrediccionRiesgoPort {
  @Override
  public Resultado predecir(double humedad, double horasDemora) {
    double valor =
        Math.min(1, Math.max(0, 0.10 + Math.max(0, humedad - 60) * 0.015 + horasDemora * 0.01));
    return new Resultado(new Probabilidad(valor), "reglas-ambientales-v1", true);
  }
}
