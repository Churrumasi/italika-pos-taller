import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { Role, UserDTO } from "../../shared/types.js";
import * as api from "../api.js";

export function UsersPage({
  token,
  onError,
  onNotice,
}: {
  token: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("SECRETARIA");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<UserDTO | null>(null);

  const load = useCallback(async () => {
    const res = await api.listUsers(token);
    setUsers(res.users);
  }, [token]);

  useEffect(() => {
    load().catch((err) =>
      onError(err instanceof Error ? err.message : "Error cargando usuarios."),
    );
  }, [load, onError]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    onError("");
    onNotice("");
    setSubmitting(true);
    try {
      const res = await api.createUser(token, {
        nombre: name,
        email,
        password,
        rol: role,
        telefono: phone,
      });
      onNotice(
        `Usuario "${res.user.nombre}" (${res.user.rol}) registrado correctamente.`,
      );
      setName("");
      setEmail("");
      setPassword("");
      setPhone("");
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : "No se pudo crear usuario.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmToggle() {
    if (!confirmToggle) return;
    onError("");
    onNotice("");
    setSubmitting(true);
    try {
      const res = await api.updateUserPermissions(token, confirmToggle.id, {
        activo: !confirmToggle.activo,
      });
      onNotice(
        `Usuario "${res.user.nombre}" marcado como ${res.user.activo ? "Activo" : "Inactivo"}.`,
      );
      setConfirmToggle(null);
      await load();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Error actualizando usuario.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Control de accesos (H7.6)</h1>
          <div className="sub">
            Administración de usuarios, roles y permisos.
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>Registrar usuario</h2>
        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="u-name">Nombre completo</label>
              <input
                id="u-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-email">Correo electrónico</label>
              <input
                id="u-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-pass">Contraseña inicial</label>
              <input
                id="u-pass"
                type="password"
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="u-role">Rol</label>
              <select
                id="u-role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                <option value="ADMIN">Administrador</option>
                <option value="SECRETARIA">Secretaria</option>
                <option value="TRABAJADOR">Trabajador</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="u-phone">Teléfono (opcional)</label>
              <input
                id="u-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Creando..." : "Crear usuario"}
            </button>
          </div>
        </form>
      </div>

      {confirmToggle ? (
        <div className="confirm-bar">
          <span>
            ¿Confirmas <b>{confirmToggle.activo ? "desactivar" : "activar"}</b>{" "}
            al usuario <b>{confirmToggle.nombre}</b> ({confirmToggle.email})?
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn primary small"
              disabled={submitting}
              onClick={handleConfirmToggle}
            >
              {submitting ? "Aplicando..." : "Confirmar"}
            </button>
            <button
              type="button"
              className="btn small"
              disabled={submitting}
              onClick={() => setConfirmToggle(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      <div className="panel">
        <h2>Usuarios registrados</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Permisos</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    No hay usuarios registrados en el sistema.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <b>{u.nombre}</b>
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <span className="badge blue">{u.rol}</span>
                    </td>
                    <td>{u.permisosEfectivos.length} activos</td>
                    <td>
                      <span className={`badge ${u.activo ? "green" : "red"}`}>
                        {u.activo ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => setConfirmToggle(u)}
                      >
                        {u.activo ? "Desactivar" : "Activar"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
