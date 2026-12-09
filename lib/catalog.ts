export type Species = {
    id: string;
    common: string;
    scientific: string;
    category: string;
    risk: string;
    biome: string;
    habitat: string;
    description: string;
    threats: string;
    tips: string;
    photo: string;
    source: string;
    credit: string;
    reference_date?: string;
};
export const risks: Record<string, string> = { NT: 'Quase ameaçada', VU: 'Vulnerável', EN: 'Em perigo', CR: 'Criticamente em perigo', LC: 'Pouco preocupante', DD: 'Dados insuficientes' };
export const catalog: Species[] = [
    { id: 'guara', common: 'Lobo-guará', scientific: 'Chrysocyon brachyurus', category: 'Mamíferos', risk: 'NT', biome: 'Cerrado', habitat: 'Campos abertos, savanas e áreas de vegetação baixa.', description: 'O maior canídeo da América do Sul tem pernas longas e pelagem avermelhada. Sua dieta inclui pequenos animais e frutos, como a lobeira, contribuindo para a dispersão de sementes.', threats: 'Perda de habitat, atropelamentos e conflitos com animais domésticos.', tips: 'Observe à distância. Não ofereça alimento e mantenha animais domésticos afastados.', photo: '/species/guara.jpg', source: 'https://www.inaturalist.org/taxa/42091', credit: "(c) Leandro Rezende, some rights reserved (CC BY-NC), uploaded by Leandro Rezende" },
    { id: 'mico', common: 'Mico-leão-dourado', scientific: 'Leontopithecus rosalia', category: 'Mamíferos', risk: 'EN', biome: 'Mata Atlântica', habitat: 'Florestas de baixada da Mata Atlântica no Rio de Janeiro.', description: 'Pequeno primata de pelagem dourada que vive em grupos e se alimenta de frutos, insetos e pequenos vertebrados. Depende da conexão entre fragmentos florestais.', threats: 'Fragmentação florestal, perda de habitat e tráfico de animais.', tips: 'Não se aproxime dos grupos nem tente tocá-los. Preserve a vegetação e os corredores florestais.', photo: '/species/mico.jpg', source: 'https://www.inaturalist.org/taxa/Leontopithecus_rosalia', credit: "(c) Giverny, some rights reserved (CC BY-NC), uploaded by Giverny" },
    { id: 'onca', common: 'Onça-pintada', scientific: 'Panthera onca', category: 'Mamíferos', risk: 'NT', biome: 'Pantanal', habitat: 'Florestas, áreas alagáveis e ambientes com cobertura vegetal.', description: 'Maior felino das Américas, reconhecido pelas rosetas escuras na pelagem. Predador de topo, participa do equilíbrio das populações de outras espécies.', threats: 'Perda de habitat, caça e conflitos com atividades pecuárias.', tips: 'Observe somente de uma distância segura. Não siga, encurrale ou tente se aproximar do animal.', photo: '/species/onca.jpg', source: 'https://www.inaturalist.org/taxa/Panthera_onca', credit: "(c) Greg Lasley, some rights reserved (CC BY-NC)" },
    { id: 'arara', common: 'Arara-azul', scientific: 'Anodorhynchus hyacinthinus', category: 'Aves', risk: 'VU', biome: 'Pantanal', habitat: 'Paisagens com palmeiras, matas e áreas abertas.', description: 'Ave de plumagem azul intensa com pele amarela ao redor dos olhos e na base do bico. Alimenta-se principalmente de sementes de palmeiras.', threats: 'Tráfico, redução de locais de nidificação e mudanças no habitat.', tips: 'Não perturbe ninhos. Fotografe sem flash e mantenha distância das árvores de reprodução.', photo: '/species/arara.jpg', source: 'https://www.inaturalist.org/taxa/Anodorhynchus_hyacinthinus', credit: "(c) Paul Donahue, some rights reserved (CC BY-NC), uploaded by Paul Donahue" },
    { id: 'tamandua', common: 'Tamanduá-bandeira', scientific: 'Myrmecophaga tridactyla', category: 'Mamíferos', risk: 'VU', biome: 'Cerrado', habitat: 'Campos, savanas e mosaicos de vegetação.', description: 'Mamífero de focinho longo e cauda volumosa. Sua alimentação é especializada em formigas e cupins, capturados com uma língua longa e pegajosa.', threats: 'Incêndios, atropelamentos e perda de habitat.', tips: 'Não bloqueie a passagem do animal. Mantenha distância e observe em silêncio.', photo: '/species/tamandua.jpg', source: 'https://www.inaturalist.org/taxa/Myrmecophaga_tridactyla', credit: "(c) Andy Jones, some rights reserved (CC BY-NC), uploaded by Andy Jones" },
    { id: 'araucaria', common: 'Araucária', scientific: 'Araucaria angustifolia', category: 'Plantas', risk: 'CR', biome: 'Mata Atlântica', habitat: 'Florestas com araucárias em regiões de altitude do Sul e Sudeste.', description: 'Conífera brasileira de copa característica. Suas sementes, conhecidas como pinhões, alimentam animais e têm importância cultural e ecológica.', threats: 'Exploração histórica de madeira e fragmentação da floresta.', tips: 'Não retire mudas nem danifique a árvore. Registre a observação e preserve o entorno.', photo: '/species/araucaria.jpg', source: 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:17518-2', credit: "(c) Mauro Berazategui, some rights reserved (CC BY-NC)" }
];
export type Person = {
    id: string;
    name: string;
    email: string;
    bio: string;
    avatar: string;
    role: string;
    birth: string;
    is_demo: number;
};
export type ImageInference = {
    model: string;
    label: string | null;
    confidence: number | null;
    species_id: string | null;
    status: 'linked' | 'pending';
    reason: 'low_score' | 'outside_catalog' | 'unavailable' | null;
};
export type Post = {
    id: string;
    author_id: string;
    title: string;
    description: string;
    image: string;
    meeting_location: string | null;
    state: string | null;
    map_point: [number, number] | null;
    observed_at: string;
    created_at: string;
    geo_status: 'ok' | 'needs_review' | null;
    validated_by: string | null;
    is_demo: number;
    species_ids: string[];
    image_inference?: ImageInference | null;
    author_name: string;
    author_avatar: string;
    author_role: string;
    likes: number;
    comments_count: number;
    liked: boolean;
    saved: boolean;
};
export type MappedPost = Post & { map_point: [number, number] };

export function isMappedPost(post: Post): post is MappedPost {
    return post.geo_status === 'ok' && post.map_point != null;
}
export type Comment = {
    id: string;
    post_id: string;
    author_id: string;
    body: string;
    created_at: string;
    name: string;
    avatar: string;
};
