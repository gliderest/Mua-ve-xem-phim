-- Chạy một lần sau schema.sql, trước khi chạy backend mới.
-- Không xóa dữ liệu. Các RPC chỉ dành cho Express/service_role.
begin;

create or replace function public.resolve_demo_showtime(p_movie uuid, p_cinema uuid, p_start timestamptz)
returns public.showtimes language plpgsql set search_path = public as $$
declare
  result showtimes;
  room uuid;
  duration int;
begin
  -- Cùng rạp: tuần tự hóa việc tìm/tạo phòng và suất demo.
  perform 1 from cinemas where id = p_cinema for update;
  if not found then raise exception 'SHOWTIME_NOT_FOUND'; end if;
  if p_start <= clock_timestamp() then raise exception 'SHOWTIME_STARTED'; end if;
  select coalesce(duration_minutes, 120) into duration from movies where id = p_movie;
  if not found then raise exception 'SHOWTIME_NOT_FOUND'; end if;
  select * into result from showtimes
    where cinema_id = p_cinema and movie_id = p_movie
      and start_time >= p_start and start_time < p_start + interval '1 minute'
    order by created_at, id limit 1;
  if found then return result; end if;

  select id into room from rooms where cinema_id = p_cinema order by created_at, id limit 1;
  if not found then
    insert into rooms (cinema_id, name, rows, cols)
      values (p_cinema, 'Phòng 1', 9, 13) returning id into room;
  end if;
  insert into showtimes (movie_id, cinema_id, room_id, date, start_time, end_time)
    values (p_movie, p_cinema, room, (p_start at time zone 'Asia/Ho_Chi_Minh')::date,
      p_start, p_start + make_interval(mins => duration))
    returning * into result;
  return result;
end;
$$;

create or replace function public.reserve_booking(p_user uuid, p_showtime uuid, p_seats uuid[], p_code text)
returns public.bookings language plpgsql set search_path = public as $$
declare
  st showtimes;
  result bookings;
  quantity int;
  total int;
  current_time_ timestamptz;
begin
  -- Cùng suất: chỉ một transaction được kiểm tra/ghi ghế tại một thời điểm.
  select * into st from showtimes where id = p_showtime for update;
  if not found then raise exception 'SHOWTIME_NOT_FOUND'; end if;
  current_time_ := clock_timestamp();
  if st.start_time <= current_time_ then raise exception 'SHOWTIME_STARTED'; end if;
  select count(*), coalesce(sum(case when seat_type = 'VIP' then st.price_vip else st.price_standard end), 0)
    into quantity, total from seats where room_id = st.room_id and id = any(p_seats);
  if quantity = 0 or quantity <> cardinality(p_seats) then raise exception 'SEAT_NOT_FOUND'; end if;
  if exists (
    select 1 from booking_seats bs join bookings b on b.id = bs.booking_id
    where b.showtime_id = st.id and bs.seat_id = any(p_seats)
      and (b.status = 'PAID' or (b.status = 'PENDING_PAYMENT' and b.expires_at > current_time_))
  ) then raise exception 'SEAT_UNAVAILABLE'; end if;

  insert into bookings (booking_code, user_id, showtime_id, total_price, expires_at)
    values (p_code, p_user, st.id, total, least(current_time_ + interval '15 minutes', st.start_time))
    returning * into result;
  insert into booking_seats (booking_id, seat_id, price)
    select result.id, id, case when seat_type = 'VIP' then st.price_vip else st.price_standard end
    from seats where room_id = st.room_id and id = any(p_seats);
  insert into payments (booking_id, amount, content_code) values (result.id, total, p_code);
  return result;
end;
$$;

create or replace function public.pay_demo_booking(p_booking uuid)
returns public.bookings language plpgsql set search_path = public as $$
declare
  result bookings;
  showtime_start timestamptz;
begin
  -- Khóa cùng suất như reserve_booking để không trả tiền cho ghế đã hết giữ.
  select s.start_time into showtime_start from showtimes s join bookings b on b.showtime_id = s.id
    where b.id = p_booking for update of s;
  select * into result from bookings where id = p_booking for update;
  if not found then raise exception 'BOOKING_NOT_FOUND'; end if;
  if result.status = 'PAID' then raise exception 'ALREADY_PAID'; end if;
  if result.status <> 'PENDING_PAYMENT' then raise exception 'NOT_PENDING'; end if;
  if least(result.expires_at, showtime_start) <= clock_timestamp() then raise exception 'BOOKING_EXPIRED'; end if;
  update payments set status = 'PAID', paid_at = clock_timestamp()
    where booking_id = p_booking and status = 'PENDING';
  if not found then raise exception 'NOT_PENDING'; end if;
  update bookings set status = 'PAID' where id = p_booking returning * into result;
  return result;
end;
$$;

revoke execute on function public.resolve_demo_showtime(uuid, uuid, timestamptz),
  public.reserve_booking(uuid, uuid, uuid[], text), public.pay_demo_booking(uuid) from public, anon, authenticated;
grant execute on function public.resolve_demo_showtime(uuid, uuid, timestamptz),
  public.reserve_booking(uuid, uuid, uuid[], text), public.pay_demo_booking(uuid) to service_role;

-- Các ứng dụng chỉ dùng REST Express. Không cho client ghi trực tiếp role/booking/payment.
revoke insert, update, delete on profiles, bookings, booking_seats, payments from anon, authenticated;
drop policy if exists "profiles public read" on profiles;
drop policy if exists "profiles owner read" on profiles;
create policy "profiles owner read" on profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists "profiles self update" on profiles;
drop policy if exists "bookings owner insert" on bookings;
drop policy if exists "bookings owner update" on bookings;
drop policy if exists "booking_seats owner insert" on booking_seats;
-- Bình luận công khai không chứa email; Express/service_role vẫn có thể quản lý.
revoke select on comments from anon, authenticated;
grant select (id, movie_id, name, content, rating, created_at) on comments to anon, authenticated;

commit;
