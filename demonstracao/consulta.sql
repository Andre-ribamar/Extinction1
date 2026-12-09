SELECT
    p.id AS id,
    p.title AS titulo,
    p.meeting_location AS "local",
    p.map_point AS ponto,
    p.image AS foto,
    p.image_inference ->> 'status' AS estado,
    ROUND((p.image_inference ->> 'confidence')::numeric * 100, 2) AS escore_pct,
    p.image_inference ->> 'reason' AS motivo,
    COALESCE((
        SELECT STRING_AGG(ps.species_id, ', ' ORDER BY ps.species_id)
        FROM extinction1_avaliacao.post_species ps
        WHERE ps.post_id = p.id
    ), 'sem vínculo') AS especies,
    p.validated_by AS validacao_humana
FROM extinction1_avaliacao.posts p
WHERE p.title LIKE 'AVAL %'
ORDER BY p.created_at, p.id;
