create table operator_reservation_access (
    operator_subject text NOT NULL,
    order_id integer NOT NULL check ( order_id > 0 ),
    reservatiopn_id uuid not null,
    primary key (operator_subject, order_id)
);