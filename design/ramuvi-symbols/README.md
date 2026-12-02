# Ramuvi Symbols — Classroom v1

Família de símbolos vetoriais da identidade Ramuvi. Catálogo interno autoral de 16 símbolos para a identidade das turmas, sem dependência de fonte de ícones ou biblioteca externa. Fonte canônica dos caminhos: `frontend/lib/classroom-theme.ts`; renderizador: `frontend/components/ui/ClassroomSymbol.tsx`. Os SVGs desta pasta são exportações individuais editáveis, verificadas por teste de paridade. Não manter duas geometrias divergentes.

## Gramática visual
- Grade 24 × 24; traço 1,75; terminações e junções arredondadas; sem preenchimento; currentColor.
- Uso preferencial: símbolos de 24–32 px nos controles; escala proporcional no grafismo decorativo. Área de interação mínima de 44 px pertence ao controle, não ao SVG.
- Símbolo decorativo oculto da árvore de acessibilidade; o controle ou contexto fornece nome textual.
- IDs estáveis, em inglês, independentes dos rótulos traduzidos e da geometria.
- Não persistir caminhos SVG, HTML, fontes ou caracteres Unicode fornecidos pelo usuário. Somente IDs da allowlist.
- Este é o primeiro subconjunto de identidade de turmas, não a substituição integral dos ícones operacionais da aplicação nem uma certificação de originalidade jurídica da marca.
- SVG individual editável em Figma/Illustrator. Não converter em icon font como padrão.

## Inventário
| ID | Aplicação |
| --- | --- |
| code | Desenvolvimento |
| terminal | Programação e automação |
| database | Dados |
| network | Redes |
| computer | Informática |
| project | Geral e projetos |
| business | Gestão |
| math | Matemática |
| security | Segurança |
| food | Gastronomia |
| health | Saúde |
| education | Educação |
| design | Design |
| languages | Idiomas |
| environment | Meio ambiente |
| industry | Indústria |

Oito IDs anteriores preservados. Novos IDs requerem atualização coordenada do contrato TypeScript, validação Java e restrição SQL. V87 amplia a restrição existente sem modificar linhas.
