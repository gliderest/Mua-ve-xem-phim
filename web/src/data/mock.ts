import type { Cinema, Room } from '@/types'

export const MOCK_CINEMAS: Cinema[] = [
  {
    id: 'c1',
    name: 'CINEGA Landmark 81',
    address: 'Tầng 68, Vinhomes Landmark 81, Bình Thạnh, TP.HCM',
    description: 'Phòng chiếu cao nhất Việt Nam, hệ thống âm thanh Dolby Atmos thế hệ mới.',
    rooms: 6,
    district: 'Bình Thạnh',
  },
  {
    id: 'c2',
    name: 'CINEGA Royal Center',
    address: '30 Tràng Tiền, Hoàn Kiếm, Hà Nội',
    description: 'Rạp cổ điển hoài cổ được cải tạo, ghế bành bọc da thật, banner nghệ thuật.',
    rooms: 4,
    district: 'Hoàn Kiếm',
  },
  {
    id: 'c3',
    name: 'CINEGA The Riviera',
    address: 'Lầu 3, The Riviera Point, 36 Nguyễn Hữu Thọ, Q.7, TP.HCM',
    description: 'Phòng VIP với ghế massage, lounge riêng trước giờ chiếu.',
    rooms: 5,
    district: 'Quận 7',
  },
]

export const MOCK_ROOMS: Room[] = [
  { id: 'r1', cinemaId: 'c1', name: 'Screen 1 — IMAX', rows: 10, cols: 14 },
  { id: 'r2', cinemaId: 'c1', name: 'Screen 2 — Dolby Atmos', rows: 9, cols: 12 },
  { id: 'r3', cinemaId: 'c2', name: 'Screen 1 — Classic', rows: 10, cols: 12 },
  { id: 'r4', cinemaId: 'c3', name: 'Screen 1 — VIP', rows: 8, cols: 10 },
]

export const MOCK_AD = {
  id: 'ad1',
  title: 'Đêm Sân Khấu Đặc Biệt',
  description: 'Suất chiếu đặc biệt đêm 31/12: phim CINEGA chọn lọc, bắn pháo hoa sau giờ chiếu tại Landmark 81.',
  cta: 'Đặt vé ngay',
  hue: 300,
}

export const formatVND = (amount: number): string =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount)
