package com.company.inventory.modules;

import java.util.EnumMap;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.repository.AppSettingRepository;
import com.company.inventory.service.SettingsService;

/** Reads and writes which optional modules the current company has switched on. */
@Service
public class ModuleService {

    private final AppSettingRepository settings;
    private final SettingsService settingsService;

    public ModuleService(AppSettingRepository settings, SettingsService settingsService) {
        this.settings = settings;
        this.settingsService = settingsService;
    }

    /** Missing settings count as on, so a module never vanishes because a row is absent. */
    @Transactional(readOnly = true)
    public boolean isEnabled(AppModule module) {
        return settings.findBySettingKey(module.settingKey())
                .map(s -> !"false".equalsIgnoreCase(String.valueOf(s.getSettingValue()).trim()))
                .orElse(true);
    }

    /** Turns exactly the given modules off and every other one on. */
    @Transactional
    public void setDisabled(Set<AppModule> off, String user) {
        Map<String, String> values = new java.util.HashMap<>();
        for (AppModule m : AppModule.values()) values.put(m.settingKey(), off.contains(m) ? "false" : "true");
        settingsService.update(values, user);
    }

    @Transactional(readOnly = true)
    public Map<AppModule, Boolean> all() {
        Map<AppModule, Boolean> out = new EnumMap<>(AppModule.class);
        for (AppModule m : AppModule.values()) out.put(m, isEnabled(m));
        return out;
    }
}
