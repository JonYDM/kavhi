import { test, expect } from 'vitest';
import { dinero, tabsDe, ROLES_CREABLES } from './format.js';

test('dinero formatea en pesos', () => {
  expect(dinero(1234.5).replace(/\s/g, ' ')).toContain('1,234.50');
});

test('cada rol ve solo sus pantallas', () => {
  expect(tabsDe('cocina')).toEqual(['cocina']);
  expect(tabsDe('caja')).toEqual(['caja']);
  expect(tabsDe('mesero')).not.toContain('usuarios');
  expect(tabsDe('superadmin')).toContain('usuarios');
  expect(tabsDe('desconocido')).toEqual([]);
});

test('el administrador no puede crear administradores', () => {
  expect(ROLES_CREABLES.administrador).not.toContain('administrador');
  expect(ROLES_CREABLES.superadmin).toContain('administrador');
});
