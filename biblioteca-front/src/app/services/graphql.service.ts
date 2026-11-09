import { Injectable } from '@angular/core';
import { Apollo } from 'apollo-angular';
import { gql } from '@apollo/client/core';

@Injectable({
  providedIn: 'root'
})
export class GraphqlService {

  constructor(private apollo: Apollo) { }

  // LOGIN
  login(email: string, password: string) {
    const LOGIN_MUTATION = gql`
      mutation Login($loginRequest: LoginRequest!) {
        login(loginRequest: $loginRequest) {
          token
          user { id email }
        }
      }
    `;
    return this.apollo.mutate({
      mutation: LOGIN_MUTATION,
      variables: { loginRequest: { email, password } }
    });
  }

  // REGISTRAR
  registrar(email: string, password: string) {
    const REGISTER_MUTATION = gql`
      mutation Registrar($registerRequest: RegisterRequest!) {
        registrar(registerRequest: $registerRequest) {
          token
          user { id email }
        }
      }
    `;
    return this.apollo.mutate({
      mutation: REGISTER_MUTATION,
      variables: { registerRequest: { email, password } }
    });
  }

  // OBTENER LIBROS
  getLibros() {
    const GET_LIBROS = gql`
      query ObtenerLibros {
        libros {
          id titulo autor categoria disponible createdAt updatedAt
        }
      }
    `;
    return this.apollo.watchQuery({ query: GET_LIBROS });
  }

  // CREAR LIBRO
  crearLibro(libro: any) {
    const CREATE_LIBRO = gql`
      mutation CrearLibro($input: LibroInput!) {
        crearLibro(input: $input) {
          id titulo autor categoria disponible createdAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: CREATE_LIBRO,
      variables: { input: libro }
    });
  }

  // ACTUALIZAR LIBRO
  actualizarLibro(id: number, libro: any) {
    const UPDATE_LIBRO = gql`
      mutation ActualizarLibro($id: ID!, $input: LibroInput!) {
        actualizarLibro(id: $id, input: $input) {
          id titulo autor categoria disponible createdAt updatedAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: UPDATE_LIBRO,
      variables: { id: id.toString(), input: libro }
    });
  }

  // ELIMINAR LIBRO
  eliminarLibro(id: number) {
    const DELETE_LIBRO = gql`
      mutation EliminarLibro($id: ID!) {
        eliminarLibro(id: $id)
      }
    `;
    return this.apollo.mutate({
      mutation: DELETE_LIBRO,
      variables: { id: id.toString() }
    });
  }

  // OBTENER MIEMBROS
  getMiembros() {
    const GET_MIEMBROS = gql`
      query ObtenerMiembros {
        miembros {
          id nombre apellido direccion telefono fechaRegistro habilitado createdAt updatedAt
        }
      }
    `;
    return this.apollo.watchQuery({ query: GET_MIEMBROS });
  }

  // CREAR MIEMBRO
  crearMiembro(miembro: any) {
    const CREATE_MIEMBRO = gql`
      mutation CrearMiembroSinAuth($input: MiembroInput!) {
        crearMiembroSinAuth(input: $input) {
          id nombre apellido direccion telefono fechaRegistro habilitado createdAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: CREATE_MIEMBRO,
      variables: { input: miembro }
    });
  }

  // ACTUALIZAR MIEMBRO
  actualizarMiembro(id: number, miembro: any) {
    const UPDATE_MIEMBRO = gql`
      mutation ActualizarMiembro($id: ID!, $input: MiembroInput!) {
        actualizarMiembro(id: $id, input: $input) {
          id nombre apellido direccion telefono fechaRegistro habilitado createdAt updatedAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: UPDATE_MIEMBRO,
      variables: { id: id.toString(), input: miembro }
    });
  }

  cambiarHabilitacionMiembro(id: string | number, habilitado: boolean) {
    return this.apollo.mutate({
      mutation: gql`
        mutation CambiarHabilitacionMiembro($id: ID!, $habilitado: Boolean!) {
          cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) {
            id habilitado
          }
        }
      `,
      variables: { id: id.toString(), habilitado },
      errorPolicy: 'none'
    });
  }

  // ELIMINAR MIEMBRO
  eliminarMiembro(id: number) {
    const DELETE_MIEMBRO = gql`
      mutation EliminarMiembro($id: ID!) {
        eliminarMiembro(id: $id)
      }
    `;
    return this.apollo.mutate({
      mutation: DELETE_MIEMBRO,
      variables: { id: id.toString() }
    });
  }

  // OBTENER USUARIOS
  getUsuarios() {
    const GET_USUARIOS = gql`
      query ObtenerUsuarios {
        usuarios {
          id email createdAt updatedAt
        }
      }
    `;
    return this.apollo.watchQuery({ query: GET_USUARIOS });
  }

  // CREAR USUARIO
  crearUsuario(usuario: any) {
    const CREATE_USUARIO = gql`
      mutation CrearUsuario($input: UsuarioInput!) {
        crearUsuario(input: $input) {
          id email createdAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: CREATE_USUARIO,
      variables: { input: usuario }
    });
  }

  // ACTUALIZAR USUARIO
  actualizarUsuario(id: number, usuario: any) {
    const UPDATE_USUARIO = gql`
      mutation ActualizarUsuario($id: ID!, $input: UsuarioInput!) {
        actualizarUsuario(id: $id, input: $input) {
          id email createdAt updatedAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: UPDATE_USUARIO,
      variables: { id: id.toString(), input: usuario }
    });
  }

  // ELIMINAR USUARIO
  eliminarUsuario(id: number) {
    const DELETE_USUARIO = gql`
      mutation EliminarUsuario($id: ID!) {
        eliminarUsuario(id: $id)
      }
    `;
    return this.apollo.mutate({
      mutation: DELETE_USUARIO,
      variables: { id: id.toString() }
    });
  }

  // OBTENER PRESTAMOS
  getPrestamos() {
    const GET_PRESTAMOS = gql`
      query ObtenerPrestamos {
        prestamos {
          id fechaPrestamo fechaDevolucionEsperada fechaDevolucionReal estado multa libroId miembroId createdAt updatedAt
        }
      }
    `;
    return this.apollo.watchQuery({ query: GET_PRESTAMOS });
  }

  // CREAR PRESTAMO
  crearPrestamo(prestamo: any) {
    const CREATE_PRESTAMO = gql`
      mutation CrearPrestamo($input: PrestamoInput!) {
        crearPrestamo(input: $input) {
          id fechaPrestamo fechaDevolucionEsperada fechaDevolucionReal estado multa libroId miembroId createdAt updatedAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: CREATE_PRESTAMO,
      variables: { input: prestamo }
    });
  }

  // ACTUALIZAR PRESTAMO
  actualizarPrestamo(id: number, prestamo: any) {
    const UPDATE_PRESTAMO = gql`
      mutation ActualizarPrestamo($id: ID!, $input: PrestamoInput!) {
        actualizarPrestamo(id: $id, input: $input) {
          id fechaPrestamo fechaDevolucionEsperada fechaDevolucionReal estado multa libroId miembroId createdAt updatedAt
        }
      }
    `;
    return this.apollo.mutate({
      mutation: UPDATE_PRESTAMO,
      variables: { id: id.toString(), input: prestamo }
    });
  }

  // ELIMINAR PRESTAMO
  eliminarPrestamo(id: number) {
    const DELETE_PRESTAMO = gql`
      mutation EliminarPrestamo($id: ID!) {
        eliminarPrestamo(id: $id)
      }
    `;
    return this.apollo.mutate({
      mutation: DELETE_PRESTAMO,
      variables: { id: id.toString() }
    });
  }

  // GENERAR QR
  generarQR() {
    const GENERAR_QR = gql`
      mutation GenerarCodigoQR {
        generarCodigoQR
      }
    `;
    return this.apollo.mutate({ mutation: GENERAR_QR });
  }

  // MIEMBROS DENTRO
  getMiembrosAdentro() {
    const GET_MIEMBROS_ADENTRO = gql`
      query MiembrosAdentro {
        miembrosAdentro {
          id fechaEntrada miembroId miembroNombre miembroApellido metodoAcceso
        }
      }
    `;
    return this.apollo.watchQuery({ query: GET_MIEMBROS_ADENTRO });
  }
}
