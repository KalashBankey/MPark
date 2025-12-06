package com.smartparking.controller;

import com.smartparking.dto.LoginRequest;
import com.smartparking.dto.SignupRequest;
import com.smartparking.dto.LoginResponse;
import com.smartparking.model.User;
import com.smartparking.service.UserService;
import com.smartparking.security.JwtUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    @Autowired
    private UserService userService;

    @Autowired
    private JwtUtil jwtUtil;

    @PostMapping("/signup")
    public ResponseEntity<?> signup(@RequestBody SignupRequest req) {
        try {
            User.Role role = User.Role.valueOf(req.role.toUpperCase());
            User u = userService.register(req.name, req.email, req.password, role);
            String token = jwtUtil.generateToken(u.getId(), u.getRole().name(), u.getEmail());
            return ResponseEntity.ok(new LoginResponse(u.getId(), u.getName(), u.getEmail(), u.getRole().name(), token, "Registered"));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(java.util.Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        var opt = userService.authenticate(req.email, req.password);
        if (opt.isPresent()) {
            User u = opt.get();
            String token = jwtUtil.generateToken(u.getId(), u.getRole().name(), u.getEmail());
            return ResponseEntity.ok(new LoginResponse(u.getId(), u.getName(), u.getEmail(), u.getRole().name(), token, "Authenticated"));
        } else {
            return ResponseEntity.status(401).body(java.util.Map.of("error", "Invalid credentials"));
        }
    }
}
