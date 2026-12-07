-- Ciudad opcional del perfil: se usa para el clima del outfit del día cuando el
-- navegador no da la ubicación (permiso denegado, GPS apagado...).
alter table public.profiles add column if not exists city      text;
alter table public.profiles add column if not exists city_lat  double precision;
alter table public.profiles add column if not exists city_lon  double precision;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_city_valid') then
    alter table public.profiles add constraint profiles_city_valid check (
      (city is null and city_lat is null and city_lon is null)
      or (city is not null and char_length(city) between 1 and 120
          and city_lat between -90 and 90 and city_lon between -180 and 180)
    );
  end if;
end $$;
