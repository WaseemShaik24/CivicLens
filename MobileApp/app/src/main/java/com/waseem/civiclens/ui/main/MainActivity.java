package com.waseem.civiclens.ui.main;

import android.content.Intent;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.fragment.app.Fragment;

import com.waseem.civiclens.R;
import com.waseem.civiclens.data.SseEventManager;
import com.waseem.civiclens.databinding.ActivityMainBinding;
import com.waseem.civiclens.ui.analytics.AnalyticsActivity;
import com.waseem.civiclens.ui.auth.LoginActivity;
import com.waseem.civiclens.ui.report.NewReportActivity;
import com.waseem.civiclens.utils.SessionManager;

public class MainActivity extends AppCompatActivity {
    private ActivityMainBinding binding;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SessionManager session = new SessionManager(this);
        if (!session.isCitizenLoggedIn()) {
            Intent intent = new Intent(this, LoginActivity.class);
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            startActivity(intent);
            finish();
            return;
        }

        binding = ActivityMainBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());
        setSupportActionBar(binding.toolbar);

        if (savedInstanceState == null) {
            loadFragment(new FeedFragment());
        }

        binding.bottomNav.setOnItemSelectedListener(item -> {
            int itemId = item.getItemId();
            if (itemId == R.id.nav_feed) {
                loadFragment(new FeedFragment());
                binding.fabNewReport.show();
                return true;
            } else if (itemId == R.id.nav_map) {
                loadFragment(new MapFragment());
                binding.fabNewReport.show();
                return true;
            } else if (itemId == R.id.nav_history) {
                loadFragment(new HistoryFragment());
                binding.fabNewReport.hide();
                return true;
            } else if (itemId == R.id.nav_ranking) {
                loadFragment(new RankingFragment());
                binding.fabNewReport.hide();
                return true;
            } else if (itemId == R.id.nav_profile) {
                loadFragment(new ProfileFragment());
                binding.fabNewReport.hide();
                return true;
            }
            return false;
        });

        binding.fabNewReport.setOnClickListener(v ->
                startActivity(new Intent(MainActivity.this, NewReportActivity.class)));

        SseEventManager.getInstance().start(this);
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        getMenuInflater().inflate(R.menu.main_top_menu, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(@NonNull MenuItem item) {
        if (item.getItemId() == R.id.action_analytics) {
            startActivity(new Intent(this, AnalyticsActivity.class));
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private void loadFragment(Fragment fragment) {
        getSupportFragmentManager()
                .beginTransaction()
                .replace(R.id.fragment_container, fragment)
                .commit();
    }
}
