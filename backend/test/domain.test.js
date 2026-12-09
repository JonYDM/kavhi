import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siguienteEstado, calcularTotal, calcularMetricas } from '../src/domain.js';

test('siguienteEstado avanza pendiente -> preparando -> lista y luego se detiene', () => {
  assert.equal(siguienteEstado('pendiente'), 'preparando');
  assert.equal(siguienteEstado('preparando'), 'lista');
  assert.equal(siguienteEstado('lista'), null);
  assert.equal(siguienteEstado('cobrada'), null);
});

test('calcularTotal evita errores de punto flotante', () => {
  const items = [{ precio: 0.1, cantidad: 3 }, { precio: 35.5, cantidad: 2 }];
  assert.equal(calcularTotal(items), 71.3);
});

test('calcularMetricas agrega total, ticket promedio y top de productos', () => {
  const ventas = [
    { total: 90, items: [{ nombre: 'Latte', cantidad: 2 }] },
    { total: 35, items: [{ nombre: 'Espresso', cantidad: 1 }, { nombre: 'Latte', cantidad: 1 }] },
  ];
  const m = calcularMetricas(ventas, 3);
  assert.equal(m.ventasHoy, 2);
  assert.equal(m.totalHoy, 125);
  assert.equal(m.ticketPromedio, 62.5);
  assert.equal(m.comandasActivas, 3);
  assert.deepEqual(m.topProductos[0], { nombre: 'Latte', cantidad: 3 });
});
