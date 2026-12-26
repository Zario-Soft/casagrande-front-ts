import { lazy, Suspense } from "react";
import { createBrowserRouter } from "react-router-dom";
import { ProtectedRoute } from "./protected-route";
import ErrorPage from "./error-page";
import Login from "src/features/login/login.page";
import Clientes from "src/features/clientes/clientes.page";
import Produtos from "src/features/produtos/produtos.page";
import Orcamentos from "src/features/orcamentos/orcamentos.page";
import Vendas from "src/features/vendas/vendas.page";
import Calendario from "src/features/calendario/calendario.page";
import ClienteExternal from "src/features/clientes/clientes-external/clientes-external.page";
import Main from "src/features/main/main.page";
import Configuracoes from "src/features/configuracoes/configuracoes.page";
import Unauthorized from "./unauthorized";

// loaded on demand, so the rest of the app does not carry it
const TryOn = lazy(() => import("src/features/try-on/try-on.page"));

export enum pageRoutes {
  CALENDARIO = '/calendario',
  CLIENTES = '/clientes',
  CLIENTES_EXTERNO = '/fill-data',
  CONFIGURACOES = '/configuracoes',
  LOGIN = '/login',
  ORCAMENTOS = '/orcamentos',
  PRODUCAO = '/producao',
  PRODUTOS = '/produtos',
  TRY_ON = '/try-on',
  VENDAS = '/vendas',
  UNAUTHORIZED = '/401',
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: (<ProtectedRoute> <Main /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.CONFIGURACOES,
    element: (<ProtectedRoute> <Configuracoes /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.CALENDARIO,
    element: (<ProtectedRoute> <Calendario /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.CLIENTES,
    element: (<ProtectedRoute> <Clientes /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.PRODUTOS,
    element: (<ProtectedRoute> <Produtos /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.ORCAMENTOS,
    element: (<ProtectedRoute> <Orcamentos /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.VENDAS,
    element: (<ProtectedRoute> <Vendas /> </ProtectedRoute>)
  },
  {
    path: pageRoutes.LOGIN,
    element: <Login />,
  },
  {
    path: pageRoutes.CLIENTES_EXTERNO,
    element: <ClienteExternal />,
  },
  {
    path: pageRoutes.TRY_ON,
    element: <Suspense fallback={null}><TryOn /></Suspense>,
  },
  {
    path: '*',
    element: <ErrorPage />
  },
  {
    path: pageRoutes.UNAUTHORIZED,
    element: <Unauthorized />
  }
]);