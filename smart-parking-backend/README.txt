Smart Parking Backend (Spring Boot + MySQL)

Run instructions:
1. Create MySQL database 'parkingdb':
   CREATE DATABASE parkingdb CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

2. Update src/main/resources/application.properties if your username/password differ (currently root/root).

3. Build and run:
   mvn clean install
   mvn spring-boot:run

APIs:
- POST /api/auth/signup {name,email,password,role}
- POST /api/auth/login {email,password}
- POST /api/parking/add {ownerId,title,latitude,longitude,capacity,rate,description,vehicleTypes}
- GET  /api/parking/all
- GET  /api/parking/nearby?lat=..&lng=..&radiusKm=2

