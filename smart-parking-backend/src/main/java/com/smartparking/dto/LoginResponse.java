package com.smartparking.dto;

public class LoginResponse {
    public Long id;
    public String name;
    public String email;
    public String role;
    public String token;
    public String message;

    public LoginResponse(Long id, String name, String email, String role, String token, String message) {
        this.id = id; this.name = name; this.email = email; this.role = role; this.token = token; this.message = message;
    }
}
