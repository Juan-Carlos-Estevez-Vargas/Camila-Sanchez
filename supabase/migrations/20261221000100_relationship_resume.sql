-- 033 · Volvimos: se reanuda la cuenta de novios.
--
-- Quita la fecha de fin que puso …1109000400_relationship_end (31 de octubre
-- de 2026). Sin relationship_end, todo vuelve a como estaba antes:
--   - el contador de «tiempo juntos» sigue sumando desde relationship_start,
--   - la portada vuelve a decir «juntos desde …»,
--   - el aniversario se celebra otra vez (tema del día y cuenta regresiva),
--   - vuelven las fechas «sólo mientras estemos juntos» («Navidad juntos»),
--   - vuelve el subtítulo del contador («Y contando…»).
-- Sólo se quita si sigue siendo la fecha de aquel corte: si alguien la cambió
-- a mano desde Configuración, no se toca.

update public.site_settings
   set relationship_end = null
 where id = 1
   and relationship_end = '2026-10-31';
