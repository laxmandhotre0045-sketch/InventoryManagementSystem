package com.company.inventory.lots;

import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.persister.entity.EntityPersister;
import org.springframework.stereotype.Component;

import com.company.inventory.entity.InventoryTransaction;

import jakarta.annotation.PostConstruct;
import jakarta.persistence.EntityManagerFactory;

/**
 * Keeps batches in step with stock (F13): every saved stock movement, from any screen or
 * service, is passed to {@link LotService#onMovement}. Runs in the movement's transaction, so
 * a rolled-back movement leaves batches untouched.
 */
@Component
public class LotListener implements PostInsertEventListener {

    private final EntityManagerFactory emf;
    private final LotService lots;

    public LotListener(EntityManagerFactory emf, LotService lots) {
        this.emf = emf;
        this.lots = lots;
    }

    @PostConstruct
    void register() {
        emf.unwrap(SessionFactoryImplementor.class).getServiceRegistry().getService(EventListenerRegistry.class)
                .appendListeners(EventType.POST_INSERT, this);
    }

    @Override
    public void onPostInsert(PostInsertEvent event) {
        if (event.getEntity() instanceof InventoryTransaction tx) {
            lots.onMovement(tx, event.getId() instanceof Number n ? n.longValue() : null);
        }
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }
}
