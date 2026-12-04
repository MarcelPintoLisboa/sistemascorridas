import { CategoriasLista } from "../components/CategoriasModal";

/** Cadastros > Categorias: categorias usadas para agrupar os materiais. */
export function Categorias() {
  return (
    <div>
      <div className="cabecalho">
        <div>
          <h1>Categorias</h1>
          <p className="ajuda">Usadas para agrupar os materiais (ex.: Tendas, Gradis, Cronometragem).</p>
        </div>
      </div>
      <section className="cartao" style={{ maxWidth: 640 }}>
        <CategoriasLista />
      </section>
    </div>
  );
}
