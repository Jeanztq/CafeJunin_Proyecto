import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { test, expect, vi } from "vitest";
import Transporte from "./Transporte";
import { api } from "./api";

vi.mock("./api", () => ({ api: vi.fn() }));

test("la ficha del supervisor incorpora novedades y deja de consultar al cerrar", async () => {
  vi.useFakeTimers();
  const envio = { loteId: "ruta-01", asignadoEn: "2026-12-18T10:00:00Z" };
  const ficha = {
    envio,
    lote: { variedad: "BOURBON", peso: { kilogramos: 12 } },
    novedades: [],
  };
  api.mockReset();
  api
    .mockResolvedValueOnce([envio])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(ficha)
    .mockResolvedValueOnce({
      ...ficha,
      novedades: [
        {
          id: "paso",
          tipo: "CONTROL",
          lugar: "Satipo",
          registradaEn: envio.asignadoEn,
        },
        {
          id: "desvio",
          tipo: "DESVIO",
          lugar: "Pichanaqui",
          descripcion: "Obras en la vía",
          registradaEn: envio.asignadoEn,
        },
      ],
    });
  try {
    const vista = render(
      <Transporte cuenta={{ roles: ["SUPERVISOR"] }} lotes={[]} />,
    );
    await act(async () => {});
    await act(async () => {
      fireEvent.click(screen.getByText("Ver envío"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(screen.getByText("Control de ruta · Satipo")).toBeTruthy();
    expect(screen.getByText("Obras en la vía")).toBeTruthy();
    vista.unmount();
    await vi.advanceTimersByTimeAsync(15000);
    expect(api).toHaveBeenCalledTimes(4);
  } finally {
    vi.useRealTimers();
    api.mockReset();
  }
});

test("el supervisor actualiza el trayecto abierto y lee la incidencia del transportista", async () => {
  const envio = {
    loteId: "lote-123",
    transportista: "chofer",
    placa: "ABC-123",
    asignadoEn: "2026-11-10T10:00:00Z",
    salida: "2026-11-10T12:00:00Z",
    pesoCargaKg: 100,
  };
  const ficha = {
    envio,
    lote: { variedad: "BOURBON", peso: { kilogramos: 120 } },
    novedades: [],
  };
  const incidencia = {
    id: "parte-1",
    tipo: "DERRUMBE",
    lugar: "La Oroya",
    descripcion: "Paso interrumpido",
    registradaEn: "2026-11-10T13:00:00Z",
  };
  api
    .mockResolvedValueOnce([envio])
    .mockResolvedValueOnce([{ subject: "chofer", nombre: "Ana" }])
    .mockResolvedValueOnce(ficha)
    .mockResolvedValueOnce({ ...ficha, novedades: [incidencia] });
  render(
    <Transporte
      cuenta={{ subject: "supervisor", roles: ["SUPERVISOR"] }}
      lotes={[]}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Ver envío" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Actualizar seguimiento" }),
  );
  await screen.findByText("Paso interrumpido");
  expect(screen.queryByRole("button", { name: "Registrar paso" })).toBeNull();
  expect(screen.queryByRole("radio", { name: /Incidencia/ })).toBeNull();
  expect(api.mock.calls.at(-1)).toEqual(["/transporte/envios/lote-123"]);
});

test("el paso normal admite solo el lugar y la incidencia exige problema y descripción", async () => {
  const envio = {
    loteId: "lote-1",
    transportista: "chofer",
    asignadoEn: "2026-11-10T10:00:00Z",
    salida: "2026-11-10T12:00:00Z",
    placa: "ABC-123",
    pesoCargaKg: 100,
  };
  const ficha = {
    envio,
    lote: { variedad: "BOURBON", peso: { kilogramos: 120 } },
    novedades: [],
  };
  const put = vi.fn((_ruta, options) =>
    Promise.resolve({
      ...JSON.parse(options.body),
      id: crypto.randomUUID(),
      registradaEn: envio.salida,
    }),
  );
  api.mockImplementation((ruta, options) =>
    options
      ? put(ruta, options)
      : Promise.resolve(ruta.endsWith("/envios") ? [envio] : ficha),
  );
  render(
    <Transporte
      cuenta={{ subject: "chofer", roles: ["TRANSPORTISTA"] }}
      lotes={[]}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Ver envío" }));
  const lugar = await screen.findByRole("textbox", { name: "Punto de ruta" });
  fireEvent.change(lugar, { target: { value: "Huancayo" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar paso" }));
  await screen.findByText("Paso registrado en Huancayo.");
  expect(JSON.parse(put.mock.calls[0][1].body)).toEqual({
    tipo: "CONTROL",
    lugar: "Huancayo",
    descripcion: "",
  });
  fireEvent.click(screen.getByRole("radio", { name: /Incidencia/ }));
  fireEvent.change(lugar, { target: { value: "La Oroya" } });
  const enviar = screen.getByRole("button", { name: "Reportar incidencia" });
  fireEvent.click(enviar);
  expect(put).toHaveBeenCalledTimes(1);
  fireEvent.change(
    screen.getByRole("combobox", { name: "Tipo de incidencia" }),
    { target: { value: "DERRUMBE" } },
  );
  fireEvent.click(enviar);
  expect(put).toHaveBeenCalledTimes(1);
  fireEvent.change(
    screen.getByRole("textbox", { name: "Descripción de la incidencia" }),
    { target: { value: "Vía bloqueada" } },
  );
  fireEvent.click(enviar);
  await screen.findByText("Incidencia reportada en La Oroya.");
  expect(JSON.parse(put.mock.calls[1][1].body)).toEqual({
    tipo: "DERRUMBE",
    lugar: "La Oroya",
    descripcion: "Vía bloqueada",
  });
});

test("el supervisor revisa la diferencia antes de cerrar y ve el comprobante", async () => {
  const envio = {
    loteId: "envio-01",
    asignadoEn: "2026-12-18T10:00:00Z",
    salida: "2026-12-18T12:00:00Z",
    placa: "JUN-123",
    pesoCargaKg: 120.5,
  };
  const ficha = {
    envio,
    lote: { variedad: "BOURBON", peso: { kilogramos: 125 } },
    novedades: [],
  };
  const datos = {
    destino: "Huancayo",
    pesoRecibidoKg: 120.25,
    estado: "OBSERVADO",
    observaciones: "Un saco húmedo",
  };
  api.mockReset();
  api
    .mockResolvedValueOnce([envio])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(ficha)
    .mockResolvedValueOnce({
      ...envio,
      recepcion: {
        ...datos,
        recibidoEn: "2026-12-18T15:00:00Z",
        diferenciaKg: -0.25,
      },
    });
  render(<Transporte cuenta={{ roles: ["SUPERVISOR"] }} lotes={[]} />);
  fireEvent.click(await screen.findByText("Ver envío"));
  fireEvent.change(await screen.findByLabelText("Destino"), {
    target: { value: datos.destino },
  });
  fireEvent.change(screen.getByLabelText("Peso recibido (kg)"), {
    target: { value: "120,250" },
  });
  fireEvent.change(screen.getByLabelText("Estado del café"), {
    target: { value: datos.estado },
  });
  expect(screen.getByText("-0.250 kg")).toBeTruthy();
  const nota = screen.getByLabelText(/Observaciones/);
  expect(nota.required).toBe(true);
  fireEvent.change(nota, { target: { value: datos.observaciones } });
  fireEvent.click(screen.getByText("Revisar recepción"));
  expect(api).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByText("Confirmar recepción y cerrar envío"));
  await screen.findByText("Envío cerrado · Huancayo");
  expect(api.mock.calls[3][0]).toBe("/transporte/envios/envio-01/recepcion");
  expect(JSON.parse(api.mock.calls[3][1].body)).toEqual(datos);
  expect(screen.queryByText("Revisar recepción")).toBeNull();
});
