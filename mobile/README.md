# CINEGA Mobile

Ứng dụng React Native, TypeScript và Expo SDK 58. Expo Router quản lý bốn tab và các màn hình đăng nhập, đăng ký, chi tiết phim theo ID. `services/api.ts` gọi REST API Express bằng `fetch` và chuyển dữ liệu sang các kiểu dùng lại từ web. Supabase Auth chạy qua Express. Expo SecureStore lưu access token trên thiết bị để gọi `/auth/me` khi mở lại app. Khi token hết hạn, người dùng đăng nhập lại vì API hiện chỉ cấp access token cho client.

## Demo bằng Expo Go

Dùng Node.js 22.13 trở lên trong dòng 22 và Expo Go hỗ trợ SDK 58. Chạy tại thư mục gốc của repo.

```bash
npm ci
cp mobile/.env.example mobile/.env
```

Trong `mobile/.env`, thay giá trị mẫu bằng URL REST của backend đang hoạt động. URL kết thúc bằng `/api`. Ví dụ khi chạy backend hiện có trên laptop với cổng 3000, dùng:

```env
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api
```

Thay địa chỉ ví dụ bằng IP LAN của laptop. Dùng HTTPS cho Render. Kiểm tra URL bằng cách mở `/api/health` trên điện thoại. Bản backend phục vụ demo cần có thay đổi thứ tự route liên hệ trong `backend/src/app.ts`. Nếu chạy backend từ repo, cấu hình các biến trong `backend/.env` theo `backend/.env.example`, rồi chạy `npm run dev:backend` từ root.

```bash
npm run start -w mobile
```

Kết nối laptop và điện thoại cùng mạng Wi-Fi. Quét QR bằng Expo Go trên Android hoặc Camera trên iOS. Nếu LAN không phù hợp, dừng Metro rồi chạy:

```bash
npm run start -w mobile -- --tunnel
```

CLI có thể yêu cầu đăng nhập Expo để tạo tunnel. Tunnel chỉ chuyển tiếp Metro. Với điện thoại nằm ngoài LAN, dùng URL HTTPS của backend có thể truy cập từ Internet.

## Kiểm tra trước buổi demo

```bash
npm run typecheck -w mobile
cd mobile
npx expo install --check
npx expo export --platform all
```

Trên điện thoại, mở hai danh mục phim, thử tìm kiếm và lọc, mở một phim theo ID. Kiểm tra lịch chiếu và gửi một bình luận thử để xác nhận bình luận xuất hiện trong danh sách. Gửi liên hệ và kiểm tra bản ghi trong Supabase bằng tài khoản quản trị dự án. Đăng ký bằng email kiểm thử hoặc đăng nhập, đóng hẳn và mở lại app để kiểm tra phiên, rồi đăng xuất. Cuối cùng, tắt mạng và thử tải lại danh sách để kiểm tra thông báo mạng và nút thử lại.

## Demo đặt vé

Trên Mobile, mở phim → chọn ngày và rạp → chọn suất chiếu đã lưu hoặc Demo → đăng nhập nếu cần → chọn ghế → xác nhận đặt vé. Nhấn **Xác nhận thanh toán demo** để mở vé điện tử. Mục **Tài khoản → Vé của tôi** cho phép mở lại đơn đang giữ ghế hoặc vé đã thanh toán.

Luồng này dùng chung các API ghế, booking và `mock-pay` với Web. Giờ chiếu demo khác nhau theo phim, ngày, rạp và cố định khi tải lại. Suất Demo được Backend chuyển thành suất chiếu đã lưu khi mở màn hình chọn ghế, giống Web. Suất đã bắt đầu không thể đặt trên Mobile. Dùng tài khoản và dữ liệu thử cho demo, không chuyển tiền thật. Backend dùng ghế mô phỏng cố định (tắt bằng DEMO_SEATS=false). Chạy migration booking-hardening.sql trong Supabase trước khi chạy phiên bản mới; booking/ghế/payment được ghi trong một transaction. Thanh toán vẫn chỉ là demo.

Khi demo với backend thật, dùng bản backend cùng phiên bản để app phân biệt lỗi dịch vụ với phiên hết hạn. Phiên hết hạn yêu cầu đăng nhập lại. Nếu đăng ký cần xác nhận email, mở liên kết trong email trước khi đăng nhập.

## Phân phối tùy chọn bằng EAS

Chạy trong `mobile/` khi đã có tài khoản Expo và được phép dùng dịch vụ. Profile `preview` thực hiện phân phối nội bộ. iOS trên máy thật cần cấu hình ký và thiết bị theo yêu cầu của Apple.

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest env:set preview --name EXPO_PUBLIC_API_URL --value 'https://YOUR-RENDER-BACKEND/api' --visibility plaintext
npx eas-cli@latest build --profile preview --platform android
```

Để chuẩn bị cập nhật OTA, cài `expo-updates` và cấu hình EAS Update trước khi tạo build preview. Sau khi đã cài build preview có runtime tương thích trên thiết bị, có thể phát hành cập nhật cho kênh `preview`.

```bash
npx expo install expo-updates
npx eas-cli@latest update:configure
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest update --channel preview --environment preview --message "Cập nhật CINEGA"
```

[Expo Go và phiên bản SDK](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/) · [Cấu hình EAS Build](https://docs.expo.dev/build/eas-json/) · [EAS Update](https://docs.expo.dev/eas-update/getting-started/)
