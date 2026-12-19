export type Route =
  | { name: "hoy" }
  | { name: "habitos" }
  | { name: "directorio" }
  | { name: "mapa" }
  | { name: "plaza" }
  | { name: "tareas" }
  | { name: "finanzas" }
  | { name: "persona"; id: string };

export function routeToHash(route: Route): string {
  switch (route.name) {
    case "habitos":
      return "#/habitos";
    case "directorio":
      return "#/directorio";
    case "mapa":
      return "#/mapa";
    case "plaza":
      return "#/plaza";
    case "tareas":
      return "#/tareas";
    case "finanzas":
      return "#/finanzas";
    case "persona":
      return `#/persona/${encodeURIComponent(route.id)}`;
    default:
      return "#/hoy";
  }
}

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, "");
  if (clean.startsWith("persona/")) {
    const id = decodeURIComponent(clean.slice("persona/".length));
    if (id) return { name: "persona", id };
  }
  if (clean.startsWith("habitos")) return { name: "habitos" };
  if (clean.startsWith("directorio")) return { name: "directorio" };
  if (clean.startsWith("mapa")) return { name: "mapa" };
  if (clean.startsWith("plaza")) return { name: "plaza" };
  if (clean.startsWith("tareas")) return { name: "tareas" };
  if (clean.startsWith("finanzas") || clean.startsWith("suscripciones")) {
    return { name: "finanzas" };
  }
  return { name: "hoy" };
}

export function routeSection(
  route: Route
):
  | "hoy"
  | "habitos"
  | "directorio"
  | "mapa"
  | "plaza"
  | "tareas"
  | "finanzas"
  | "persona" {
  return route.name;
}
