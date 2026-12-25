# BÁO CÁO TÓM TẮT DỰ ÁN: HỆ THỐNG ĐẶT VÉ XEM PHIM CINEGA

**Tên dự án:** CINEGA — Cinema Ticket Booking System  
**Cấu trúc mã nguồn:** Monorepo (`Mua-ve-xem-phim/`) gồm 3 phân hệ: `backend/`, `web/`, `mobile/`  
**Công nghệ chính:** React 18 + Vite + TypeScript + GSAP + Custom CSS | Express + TypeScript + Supabase (PostgreSQL & Auth) + TMDB API | React Native + Expo SDK 58 + Expo Router  

---

## 1. Các chức năng

### 1.1. Phân hệ Backend Web (`backend/`)
REST API xây dựng bằng **Express + TypeScript + Supabase**, tích hợp **Zod** (validate dữ liệu), **Helmet** (CSP & bảo mật HTTP header), **CORS**, đồng thời hỗ trợ phục vụ trực tiếp bản build tĩnh `web/dist` trên cùng một Web Service.

- **Xác thực & hồ sơ người dùng (`/api/auth`):**
  - Đăng ký (`POST /register`), đăng nhập (`POST /login`), lấy thông tin phiên hiện tại (`GET /me`), đăng xuất (`POST /logout`).
  - Xác thực qua **Supabase Auth**, tự động khởi tạo/khôi phục hồ sơ trong bảng `profiles` (xử lý tránh trùng `username` khi có request đồng thời).
  - Middleware `requireAuth` và `requireAdmin` phân quyền `USER` / `ADMIN`.
- **Danh mục phim, rạp, phòng & suất chiếu (`/api`):**
  - Danh sách phim (`GET /movies`, lọc theo `NOW_SHOWING`, `COMING_SOON`, `ENDED`), chi tiết phim (`GET /movies/:id`).
  - Tự động đồng bộ dữ liệu phim Việt Nam từ **TMDB API** vào Supabase theo cơ chế cache TTL 30 phút (hoặc ép làm mới qua `?refresh=1`).
  - Proxy lấy trailer YouTube từ TMDB (`GET /api/tmdb/videos/:tmdbId`, ưu tiên `vi-VN` rồi đến `en-US`, tránh lộ API key ở frontend).
  - Danh sách rạp & phòng chiếu (`GET /cinemas`, `GET /cinemas/:id`, `GET /rooms/:id`).
  - Suất chiếu theo phim (`GET /movies/:id/showtimes`) và theo rạp/ngày (`GET /cinemas/:id/showtimes`), kết hợp suất thật trong DB với khung giờ chuẩn 7 ngày tới.
  - Chi tiết suất chiếu & sơ đồ ghế thời gian thực (`GET /showtimes/:id`, `GET /showtimes/:id/seats`), tự động sinh phòng/ghế mặc định nếu thiếu và đối chiếu ghế đã đặt.
- **Đặt vé & thanh toán (`/api/bookings`, `/api/webhooks/sepay`):**
  - Tạo đặt vé ở trạng thái `PENDING_PAYMENT` với mã vé duy nhất (`CINE...`), giữ ghế 15 phút (`expires_at`), lưu `booking_seats` và tạo bản ghi `payments`.
  - Chặn đặt trùng ghế (`409 SEAT_UNAVAILABLE`), tính tổng tiền theo loại ghế `STANDARD` / `VIP`.
  - Lịch sử vé của tôi (`GET /bookings`) và chi tiết vé (`GET /bookings/:id`, giới hạn chủ sở hữu hoặc Admin).
  - Endpoint mô phỏng thanh toán demo (`POST /bookings/:id/mock-pay`) chuyển trạng thái sang `PAID`.
  - Endpoint webhook **SePay** (`POST /api/webhooks/sepay`) khớp mã `CINE\d{5}` trong nội dung chuyển khoản để tự động xác nhận `PAID`.
- **Bình luận, liên hệ & lượt xem:**
  - Xem/gửi bình luận & đánh giá sao cho phim (`GET/POST /movies/:id/comments`).
  - Gửi tin nhắn liên hệ (`POST /contact`), ghi nhận lượt xem trang (`POST /api/views`).
  - Endpoint kiểm tra sức khỏe dịch vụ (`GET /health`, `GET /api/health`).
- **Quản trị Admin (`/api/admin`):**
  - Thống kê tổng quan (`GET /stats`: phim, rạp, đặt vé, vé đã/chờ thanh toán, bình luận, liên hệ, người dùng, lượt xem).
  - CRUD phim (`GET/POST/PUT/DELETE /admin/movies`) và đồng bộ thủ công TMDB (`POST /admin/movies/sync-tmdb`).
  - CRUD suất chiếu (`GET/POST/PUT/DELETE /admin/showtimes`).
  - Xem/xóa bình luận (`GET/DELETE /admin/comments`) và xem/cập nhật trạng thái liên hệ (`GET/PUT /admin/contact`).
- **Cơ sở dữ liệu (`backend/src/db/schema.sql`):**
  - Đầy đủ 13 bảng (`profiles`, `movies`, `cinemas`, `rooms`, `seats`, `showtimes`, `bookings`, `booking_seats`, `payments`, `comments`, `contact_messages`, `website_views`, `advertisements`), enum, index, trigger `updated_at`, hàm RPC (`is_admin`, `sync_movie_status`, `increase_view`), chính sách **RLS (Row Level Security)** và dữ liệu seed cho 3 cụm rạp.

### 1.2. Phân hệ Frontend Web (`web/`)
Ứng dụng SPA xây dựng bằng **React 18 + Vite + TypeScript + React Router v6 + GSAP + Custom CSS thuần** (không sử dụng thư viện UI ngoài), hỗ trợ Dark/Light theme và responsive.

- **Trang chủ (`/`):** Giới thiệu phim nổi bật, banner quảng cáo popup (`AdPopup`), hiệu ứng chuyển động GSAP.
- **Danh mục & tìm kiếm phim (`/movies`):** Hiển thị phim đang chiếu/sắp chiếu đồng bộ từ backend (fallback TMDB client nếu catalog rỗng).
- **Chi tiết phim (`/movies/:id`):** Thông tin phim, poster/backdrop, nhúng trailer YouTube qua proxy backend, chọn lịch chiếu theo rạp/ngày, khu vực bình luận & đánh giá sao (`CommentSection`, `RatingStars`).
- **Hệ thống rạp (`/cinemas`):** Danh sách cụm rạp, địa chỉ, số phòng chiếu và lịch chiếu theo rạp.
- **Đặt vé & chọn ghế (`/booking/:showtimeId`):** Hiển thị sơ đồ ghế `STANDARD`/`VIP`, phân biệt ghế trống/đã đặt/đang chọn, tính tạm tính tiền và tạo booking.
- **Thanh toán (`/payment/:bookingId`):** Hiển thị thông tin chuyển khoản ngân hàng, mã QR demo (`MockQrSvg`), nội dung chuyển khoản bắt buộc, đồng hồ đếm ngược 15 phút (`useCountdown`) và nút mô phỏng xác nhận thanh toán.
- **Vé điện tử & Lịch sử vé (`/ticket/:bookingId`, `/my-tickets`):** Hiển thị vé điện tử có hiệu ứng GSAP, mã vé, thông tin rạp/phòng/suất/ghế, mã QR đổi soát và danh sách vé đã đặt.
- **Tài khoản (`/login`, `/register`):** Đăng nhập, đăng ký, khôi phục phiên qua token lưu ở `localStorage`, xử lý sự kiện hết hạn phiên (`cinega-expired`), guard `RequireAuth` & `RequireAdmin`.
- **Trang thông tin & hỗ trợ (`/about`, `/contact`):** Giới thiệu hệ thống và form gửi liên hệ tới backend.
- **Trang quản trị Admin (`/admin/*`):**
  - Thống kê (`AdminStats`): lấy dữ liệu thật từ `/api/admin/stats`.
  - Quản lý suất chiếu (`AdminShowtimes`): thêm (hỗ trợ chọn nhiều khung giờ), sửa, xóa suất chiếu trực tiếp qua API.
  - Quản lý phim (`AdminMovies`), bình luận (`AdminComments`), liên hệ (`AdminContact`).
- **Trải nghiệm người dùng:** ErrorBoundary toàn cục, Navbar/Footer tùy biến, chuyển đổi giao diện sáng/tối (`ThemeToggle`).

### 1.3. Phân hệ Mobile (`mobile/`)
Ứng dụng di động xây dựng bằng **React Native 0.88 + TypeScript + Expo SDK 58 + Expo Router**, dùng chung REST API Express với web.

- **Điều hướng 4 tab chính (`app/(tabs)/`):**
  - **Trang chủ (`index.tsx`):** Màn hình chính thương hiệu CINEGA.
  - **Phim (`movies.tsx`):** Xem danh sách phim theo danh mục, tìm kiếm và lọc phim, xử lý trạng thái lỗi mạng & nút thử lại.
  - **Liên hệ (`contact.tsx`):** Form gửi thông điệp liên hệ trực tiếp về backend/Supabase.
  - **Tài khoản (`profile.tsx`):** Quản lý thông tin người dùng và đăng xuất.
- **Xác thực (`app/login.tsx`, `app/register.tsx`):** Đăng nhập/đăng ký qua Express + Supabase Auth; lưu access token an toàn bằng **Expo SecureStore** và tự động gọi `/auth/me` khi mở lại ứng dụng.
- **Chi tiết phim & chọn suất chiếu (`app/movie/[id].tsx`):** Hiển thị poster, trạng thái chiếu, thể loại, thời lượng, ngày công chiếu, điểm đánh giá, nội dung tóm tắt, chọn ngày/rạp để xem suất chiếu (gồm suất đã lưu và suất Demo đồng bộ với web, dùng chung hàm thời gian từ `web/src/lib/time`), khóa suất đã bắt đầu, đọc/gửi bình luận đánh giá sao.
- **Đặt vé & chọn ghế (`app/booking/[id].tsx`):** Sơ đồ ghế cuộn ngang theo hàng, phân biệt ghế thường, ghế VIP (viền vàng), ghế đang chọn (nền vàng) và ghế đã giữ (mờ/khóa); tính tạm tính tiền theo `STANDARD`/`VIP`; tự động bỏ chọn và tải lại khi gặp xung đột `409 SEAT_UNAVAILABLE`; bảo vệ truy cập bằng `BookingAccess` (tự động điều hướng đăng nhập/hết hạn phiên `401` và quay lại đúng màn hình `returnTo`).
- **Thanh toán mô phỏng & Vé điện tử (`app/ticket/[id].tsx`):** Hiển thị mã vé, trạng thái (`Chờ thanh toán`, `Đã thanh toán`, `Đã hết hạn`, `Đã hủy`), phim/rạp/phòng/suất/ghế/tổng tiền, đồng hồ đếm ngược giữ ghế theo giây và nút **Xác nhận thanh toán demo** gọi API `mock-pay` dùng chung với web.
- **Vé của tôi (`app/tickets.tsx`):** Truy cập từ tab **Tài khoản**, tự động làm mới danh sách khi quay lại màn hình (`useFocusEffect`), cho phép mở lại đơn đang giữ ghế hoặc vé đã thanh toán.
- **Tái sử dụng mã nguồn:** Chuẩn hóa dữ liệu qua `services/api.ts`, `services/booking.ts` và hook `services/useResource.ts`; giao diện đồng bộ bảng màu dark/gold với web (`theme.ts`).

---

## 2. Mức độ hoàn thiện

| Phân hệ | Hạng mục chính | Mức độ | Ghi chú thực tế từ mã nguồn |
| :--- | :--- | :---: | :--- |
| **Backend Web** | Auth, Catalog, TMDB Sync, Proxy Trailer, Contact, Views, Admin API | **~90–95%** | Đầy đủ route, validate Zod, phân quyền, schema PostgreSQL & RLS. |
| **Backend Web** | Đặt vé & Thanh toán (Booking + SePay Webhook) | **~80%** | Đã có tạo booking, giữ ghế, mock-pay và webhook SePay. Chưa dùng transaction nguyên tử (atomic) cho bước kiểm tra ghế + ghi booking/payment; cần cấu hình SePay key thật khi chạy production. |
| **Frontend Web** | Trang người dùng (Trang chủ, Phim, Chi tiết, Rạp, Chọn ghế, Vé điện tử, Auth, Liên hệ) | **~90%** | Kết nối đầy đủ API thật, UI custom CSS + GSAP, responsive và hỗ trợ Dark/Light mode. |
| **Frontend Web** | Thanh toán QR | **~75%** | Đang dùng `MockQrSvg` và nút *"Tôi đã chuyển khoản (demo)"* gọi `mock-pay` thay vì VietQR thật & polling webhook SePay. |
| **Frontend Web** | Trang quản trị Admin | **~85%** | **Thống kê**, **Suất chiếu (CRUD)**, **xóa phim**, **xóa bình luận** và **đánh dấu xử lý liên hệ** đã nối API thật. Chỉ còn form thêm/sửa phim thủ công trên UI chưa triển khai (backend đã có API `POST/PUT /admin/movies` và đồng bộ TMDB). |
| **Mobile** | Điều hướng, Danh mục phim, Chi tiết phim, Suất chiếu theo ngày/rạp (thật + Demo), Bình luận, Liên hệ, Auth + SecureStore | **~85–90%** | Hoạt động ổn định trên Expo Go (SDK 58), đồng bộ suất chiếu Demo với web, kiểm soát lỗi mạng/hết hạn phiên tốt. |
| **Mobile** | Đặt vé, Chọn ghế, Thanh toán demo & Vé của tôi | **~80–85%** | Đã hoàn thiện luồng chọn ghế → tạo booking → giữ ghế có đếm ngược → thanh toán demo (`mock-pay`) → vé điện tử demo → danh sách **Vé của tôi**, dùng chung API với web. Cần nâng cấp thanh toán VietQR/SePay thật và transaction nguyên tử ở backend trước khi vận hành thực tế. |

**Tổng thể dự án:** Khoảng **85%**. Luồng cốt lõi end-to-end trên cả **Web và Mobile** (duyệt phim → xem chi tiết → chọn suất → chọn ghế → thanh toán mô phỏng → nhận vé điện tử → lịch sử vé) đã chạy hoàn chỉnh trên cùng hệ thống REST API.

---

## 3. Phân công nhiệm vụ của từng thành viên

| STT | Họ và tên | MSSV | Phụ trách |
| :-: | :--- | :---: | :--- |
| 1 | **Bùi Thái Sơn** | 20233874 | **Backend Web** |
| 2 | **Lê Duy Đức** | 20233838 | **Frontend Web** |
| 3 | **Hà Duyên Hùng** | 20233851 | **Mobile** |

---

## 4. Hướng dẫn cài đặt và sử dụng

### 4.1. Yêu cầu môi trường
- **Node.js:** >= 20 cho web/backend (**Node.js >= 22.13** nếu chạy mobile Expo SDK 58).
- **npm:** đi kèm Node.js (dự án dùng npm workspaces).
- **Tài khoản Supabase:** để tạo PostgreSQL và Auth.
- **TMDB API Key:** (khuyến nghị) để đồng bộ phim và trailer.
- **Expo Go (SDK 58):** cài trên điện thoại Android/iOS nếu chạy thử phân hệ mobile.

### 4.2. Thiết lập cơ sở dữ liệu (Supabase)
1. Tạo project mới trên Supabase.
2. Vào **SQL Editor**, dán toàn bộ nội dung file `Mua-ve-xem-phim/backend/src/db/schema.sql` và nhấn **Run** để tạo bảng, RLS, hàm RPC và dữ liệu seed cho 3 cụm rạp.
3. Vào **Authentication → Sign In / Up → Email**: tắt **Confirm email** nếu muốn tài khoản đăng ký được kích hoạt ngay để kiểm thử.
4. Lấy `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` trong **Project Settings → API**.

### 4.3. Cài đặt và cấu hình biến môi trường
Tại thư mục `Mua-ve-xem-phim/`:

```bash
npm install
```

Tạo các file `.env` từ file mẫu:
- **Backend (`backend/.env`):** copy từ `backend/.env.example`, điền:
  ```env
  NODE_ENV=development
  PORT=3000
  SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
  SUPABASE_ANON_KEY=YOUR_ANON_KEY
  JWT_SECRET=CHANGE_ME_RANDOM_STRING
  FRONTEND_URL=http://localhost:5173
  TMDB_API_KEY=YOUR_TMDB_API_KEY
  ```
- **Web (`web/.env`):** copy từ `web/.env.example`, cấu hình:
  ```env
  VITE_API_URL=http://localhost:3000/api
  VITE_TMDB_API_KEY=YOUR_TMDB_API_KEY
  VITE_TMDB_IMAGE_BASE=https://image.tmdb.org/t/p
  ```
- **Mobile (`mobile/.env`):** copy từ `mobile/.env.example`, trỏ tới địa chỉ IP LAN của máy chạy backend (hoặc URL Render HTTPS), kết thúc bằng `/api`:
  ```env
  EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api
  ```

### 4.4. Chạy ứng dụng ở môi trường Local

Mở các terminal tại thư mục `Mua-ve-xem-phim/`:

1. **Chạy Backend (cổng 3000):**
   ```bash
   npm run dev:backend
   ```
   Kiểm tra hoạt động: mở `http://localhost:3000/api/health`.

2. **Chạy Frontend Web (cổng 5173):**
   ```bash
   npm run dev:web
   ```
   Truy cập trình duyệt tại `http://localhost:5173`. (Hoặc chạy nhanh bằng script `start-web.bat` trên Windows.)

3. **Chạy Mobile (Expo Go):**
   ```bash
   npm run start -w mobile
   ```
   Kết nối máy tính và điện thoại cùng mạng Wi-Fi, quét mã QR bằng **Expo Go** (Android) hoặc **Camera** (iOS). Nếu khác mạng, dùng chế độ tunnel:
   ```bash
   npm run start -w mobile -- --tunnel
   ```

### 4.5. Hướng dẫn deploy Web + Backend (Render)
Dự án đã có sẵn Blueprint `render.yaml` chạy cả API và bản build tĩnh của web trong 1 Web Service:
- **Build Command:** `npm install && npm run build:backend && npm run build:web`
- **Start Command:** `npm run start:backend`
- Khai báo đầy đủ biến môi trường trên Render Dashboard: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `JWT_SECRET`, `FRONTEND_URL`, `TMDB_API_KEY` (và `SEPAY_API_KEY`, `SEPAY_WEBHOOK_SECRET` nếu dùng SePay thật).

### 4.6. Hướng dẫn sử dụng nhanh
- **Người dùng (Web):**
  1. Vào **Phim** để xem danh sách phim đang chiếu/sắp chiếu → chọn một phim để xem thông tin, trailer và đánh giá.
  2. Chọn rạp, ngày và suất chiếu → vào trang chọn ghế (`STANDARD` / `VIP`).
  3. Đăng nhập (hoặc đăng ký tài khoản mới) → xác nhận đặt vé để chuyển sang trang thanh toán.
  4. Tại trang thanh toán (giữ ghế 15 phút), kiểm tra mã vé và nhấn **Tôi đã chuyển khoản (demo)** để mô phỏng hoàn tất giao dịch.
  5. Nhận **vé điện tử** có mã QR và xem lại bất kỳ lúc nào tại mục **Vé của tôi**.
- **Quản trị viên (Web):**
  - Tài khoản có cột `role = 'ADMIN'` trong bảng `profiles` (cập nhật trên Supabase) có thể truy cập `/admin` để xem thống kê và quản lý suất chiếu/dữ liệu.
- **Người dùng (Mobile):**
  - Chuyển đổi giữa 4 tab **Trang chủ / Phim / Liên hệ / Tài khoản**.
  - Ở tab **Phim**, có thể tìm kiếm, lọc và chạm vào phim để xem nội dung, chọn ngày/rạp/suất chiếu (đã lưu hoặc Demo) và gửi bình luận.
  - Chạm suất chiếu → đăng nhập (nếu chưa) → chọn ghế → **Xác nhận đặt vé** → nhấn **Xác nhận thanh toán demo** để nhận **Vé điện tử demo**.
  - Vào **Tài khoản → Vé của tôi** để mở lại các đơn đang giữ ghế hoặc vé đã thanh toán.
  - Phiên đăng nhập được lưu bằng SecureStore và tự khôi phục khi mở lại ứng dụng; khi hết hạn sẽ yêu cầu đăng nhập lại.
