package com.smartparking.service;

import com.smartparking.model.User;
import com.smartparking.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.bcrypt.BCrypt;
import org.springframework.stereotype.Service;
import java.util.Optional;

@Service
public class UserService {

    @Autowired
    private UserRepository userRepo;

    public User register(String name, String email, String rawPassword, User.Role role) throws Exception {
        Optional<User> existing = userRepo.findByEmail(email);
        if (existing.isPresent()) throw new Exception("Email already registered");
        String hashed = BCrypt.hashpw(rawPassword, BCrypt.gensalt());
        User u = new User(name, email, hashed, role);
        return userRepo.save(u);
    }

    public Optional<User> authenticate(String email, String rawPassword) {
        Optional<User> u = userRepo.findByEmail(email);
        if (u.isPresent()) {
            if (BCrypt.checkpw(rawPassword, u.get().getPassword())) return u;
        }
        return Optional.empty();
    }

    public Optional<User> findById(Long id) {
        return userRepo.findById(id);
    }
}
