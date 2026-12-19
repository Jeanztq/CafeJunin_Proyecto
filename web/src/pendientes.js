// Una clave por lote evita sobrescribir las capturas de otra pestaña.
export function colaCosechas(config, subject) {
  const espacio = [config.entorno, config.url, config.realm, subject];
  const prefijo = "cafejunin:cosechas:v1:" + JSON.stringify(espacio) + ":";
  return {
    leer() {
      try {
        return Object.keys(localStorage)
          .filter((clave) => clave.startsWith(prefijo))
          .map((clave) => {
            const lote = JSON.parse(localStorage.getItem(clave));
            if (!lote?.id || clave !== prefijo + lote.id) throw new Error();
            return lote;
          });
      } catch {
        throw new Error("No se pudieron leer las cosechas de este navegador.");
      }
    },
    guardar(lote) {
      try {
        localStorage.setItem(prefijo + lote.id, JSON.stringify(lote));
      } catch {
        throw new Error(
          "No se pudo guardar en este dispositivo. Conserva el formulario abierto y vuelve a intentarlo con conexión.",
        );
      }
    },
    quitar(id) {
      localStorage.removeItem(prefijo + id);
    },
  };
}
